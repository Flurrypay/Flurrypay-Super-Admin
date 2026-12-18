import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AdminProvider } from "@/features/auth/admin-context";
import type { CurrentAdmin } from "@/features/auth/api";
import * as opsApi from "@/features/operations/api";
import { PayoutOutcome } from "@/features/transactions/payout-outcome";
import { ResolvePendingDialog } from "@/features/transactions/resolve-pending-dialog";

function makeAdmin(overrides: Partial<CurrentAdmin>): CurrentAdmin {
  return {
    id: "adm-1",
    firstName: "Support",
    lastName: "Staff",
    email: "support@flurrypay.io",
    userName: "support",
    role: "admin",
    permissions: ["transactions.view", "transactions.reverse", "support.reply"],
    hasActivated2FA: true,
    pinIsSet: true,
    trustedDeviceCount: 1,
    recoveryCodesRemaining: 0,
    ...overrides,
  };
}

describe("FalconPay failure display & support-case-free refund", () => {
  it("shows the actual FalconPay failure response in PayoutOutcome without asking for a support case ID", () => {
    render(
      <PayoutOutcome
        manualReview
        data={{
          reference: "TRANSFER_1797518014734_8esyur3uf",
          amount: 18000,
          status: "PROCESSING",
          reversedAt: null,
          provider: "falconpay",
          providerStatus: "NOT_FOUND",
          lookupState: "EMPTY",
          recordedFailureMessage: "Insufficient balance in FalconPay settlement wallet",
          recordedHttpStatus: 422,
          providerStatusCode: "ERR_BAL",
          recordedFailureCode: "FALCONPAY_ERR_BAL",
          recordedProviderResponse: {
            success: false,
            status_code: "ERR_BAL",
            message: "Insufficient balance in FalconPay settlement wallet",
          },
          canRefund: false,
          canReviewTrace: true,
          wallet: { debit: 18100, credited: 0, refund: "NONE", hasNonFeeCredit: false },
          recommendedAction: "WAIT",
        }}
      />,
    );

    expect(
      screen.getByText("Insufficient balance in FalconPay settlement wallet"),
    ).toBeInTheDocument();
    expect(screen.getByText(/HTTP 422 · Provider code: ERR_BAL/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/FalconPay support case ID/i)).not.toBeInTheDocument();
  });

  for (const admin of [
    makeAdmin({ id: "sup-1", role: "superAdmin", permissions: [] }),
    makeAdmin({
      id: "staff-1",
      role: "admin",
      permissions: ["transactions.view", "support.reply", "transactions.reverse"],
    }),
    makeAdmin({ id: "exec-1", role: "executive", permissions: [] }),
  ]) {
    it(`lets ${admin.role} confirm and refund without a FalconPay support case ID`, async () => {
      const checkSpy = vi.spyOn(opsApi, "checkProviderStatus").mockResolvedValue({
        reference: "TRANSFER_1797518014734_8esyur3uf",
        amount: 18000,
        status: "PROCESSING",
        reversedAt: null,
        provider: "falconpay",
        providerStatus: "NOT_FOUND",
        lookupState: "EMPTY",
        recordedFailureMessage: "NIP switch rejected payout",
        recordedHttpStatus: 400,
        canRefund: false,
        canReviewTrace: true,
        wallet: { debit: 18100, credited: 0, refund: "NONE", hasNonFeeCredit: false },
        recommendedAction: "WAIT",
      });
      const refundSpy = vi
        .spyOn(opsApi, "refundAfterTrace")
        .mockResolvedValue({ message: "Refunded ₦18,100.00" });

      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });

      render(
        <QueryClientProvider client={queryClient}>
          <AdminProvider admin={admin}>
            <ResolvePendingDialog
              reference="TRANSFER_1797518014734_8esyur3uf"
              localStatus="PROCESSING"
              amount={18000}
              customerName="Olamide Akinyemi"
              open
              onOpenChange={() => {}}
            />
          </AdminProvider>
        </QueryClientProvider>,
      );

      expect(await screen.findByText("NIP switch rejected payout")).toBeInTheDocument();
      expect(screen.queryByLabelText(/FalconPay support case ID/i)).not.toBeInTheDocument();

      const refundButton = screen.getByRole("button", { name: /Refund to Customer Wallet/i });
      expect(refundButton).toBeEnabled();
      fireEvent.click(refundButton);

      fireEvent.change(await screen.findByLabelText(/Reason for refund/i), {
        target: { value: "Confirmed from FalconPay failure response that transfer failed" },
      });
      fireEvent.change(screen.getByLabelText(/Authenticator code/i), {
        target: { value: "123456" },
      });
      fireEvent.click(screen.getByRole("checkbox"));
      fireEvent.click(screen.getByRole("button", { name: /Refund Amount & Fee/i }));

      await waitFor(() => {
        expect(refundSpy).toHaveBeenCalledWith("TRANSFER_1797518014734_8esyur3uf", {
          amount: 18100,
          confirmedUnpaid: true,
          note: "Confirmed from FalconPay failure response that transfer failed",
          twoFACode: "123456",
        });
      });

      checkSpy.mockRestore();
      refundSpy.mockRestore();
    });
  }
});
