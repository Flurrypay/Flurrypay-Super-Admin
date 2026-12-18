"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  LoaderCircleIcon,
  RefreshCwIcon,
  RotateCcwIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmActionDialog } from "@/components/confirm/confirm-action-dialog";
import { Amount } from "@/components/format/amount";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAdmin } from "@/features/auth/admin-context";
import { hasPermission } from "@/features/auth/permissions";
import {
  checkProviderStatus,
  markStrandedDelivered,
  refundAfterTrace,
  refundStranded,
} from "@/features/operations/api";

import { PayoutOutcome } from "./payout-outcome";

interface ResolvePendingDialogProps {
  reference: string;
  localStatus: string;
  amount?: number | string | null;
  currency?: string | null;
  customerName?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

export function ResolvePendingDialog({
  reference,
  localStatus,
  amount,
  currency = "NGN",
  customerName,
  open,
  onOpenChange,
  onSuccess,
}: ResolvePendingDialogProps) {
  const admin = useAdmin();
  const queryClient = useQueryClient();

  const canResolve =
    hasPermission(admin, "wallets.withdraw") ||
    hasPermission(admin, "transactions.reverse") ||
    admin.role === "executive";

  const [confirmAction, setConfirmAction] = useState<"trace" | "refund" | "delivered" | null>(null);

  const statusQuery = useQuery({
    queryKey: ["provider-status", reference],
    queryFn: ({ signal }) => checkProviderStatus(reference, signal),
    enabled: open && Boolean(reference),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  const providerData = statusQuery.data;
  const currentStatus =
    (providerData?.reference === reference && providerData.status) || localStatus || "Unknown";
  const lookup = providerData?.lookupState;
  const stopped = lookup === "NOT_SENT" && providerData?.providerStatus === "NOT_FOUND";
  const verified =
    statusQuery.isSuccess &&
    !statusQuery.isFetching &&
    providerData?.reference === reference &&
    (!lookup || lookup === "MATCHED" || stopped) &&
    !providerData.reversedAt;
  const canRefund =
    verified &&
    ["PENDING", "PROCESSING"].includes(currentStatus) &&
    providerData.canRefund &&
    ((stopped && currentStatus === "PENDING" && providerData.wallet?.refund === "NONE") ||
      (providerData.settlementDebited === false &&
        ["FAILED", "REVERSED"].includes(providerData.providerStatus)));
  const delivered = verified && providerData.providerStatus === "SUCCESS";

  const manual = confirmAction === "trace";
  const canReviewRefund = canResolve;
  const eligible =
    canReviewRefund &&
    statusQuery.isSuccess &&
    !statusQuery.isFetching &&
    providerData?.reference === reference &&
    Boolean(providerData.canReviewTrace) &&
    ((lookup === "EMPTY" && providerData.providerStatus === "NOT_FOUND") ||
      (lookup === "MATCHED" &&
        ["FAILED", "REVERSED"].includes(providerData.providerStatus) &&
        !canRefund)) &&
    ["PENDING", "PROCESSING"].includes(currentStatus) &&
    !providerData.reversedAt &&
    providerData.wallet?.refund === "NONE" &&
    providerData.wallet.debit > 0;
  const canRefundAny = canRefund || eligible;
  const refundMutation = useMutation({
    mutationFn: async ({ note, twoFACode }: { note: string; twoFACode: string }) => {
      if (manual) {
        if (!eligible || !providerData.wallet || providerData.reference !== reference)
          throw new Error("Transfer changed. Recheck before refunding.");
        return refundAfterTrace(reference, {
          amount: providerData.wallet.debit,
          confirmedUnpaid: true,
          note,
          twoFACode,
        });
      }
      return refundStranded(reference, { note, twoFACode });
    },
    onSuccess: async (data) => {
      toast.success(data.message || "Transaction refunded to customer wallet (amount + fee).");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["transaction", reference] }),
        queryClient.invalidateQueries({ queryKey: ["transactions"] }),
        queryClient.invalidateQueries({ queryKey: ["stranded"] }),
        queryClient.invalidateQueries({ queryKey: ["audit-log"] }),
      ]);
      setConfirmAction(null);
      onOpenChange(false);
      onSuccess?.();
    },
  });

  const markDeliveredMutation = useMutation({
    mutationFn: async ({ note, twoFACode }: { note: string; twoFACode: string }) => {
      return markStrandedDelivered(reference, { note, twoFACode });
    },
    onSuccess: async (data) => {
      toast.success(data.message || "Transaction marked as delivered.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["transaction", reference] }),
        queryClient.invalidateQueries({ queryKey: ["transactions"] }),
        queryClient.invalidateQueries({ queryKey: ["stranded"] }),
        queryClient.invalidateQueries({ queryKey: ["audit-log"] }),
      ]);
      setConfirmAction(null);
      onOpenChange(false);
      onSuccess?.();
    },
  });

  const traceRequired = providerData?.providerStatus === "NOT_FOUND" && !stopped;

  return (
    <>
      <Dialog open={open && confirmAction === null} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[92dvh] grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto p-4 [overflow-wrap:anywhere] sm:max-w-xl sm:p-6">
          <DialogHeader className="pr-7">
            <DialogTitle>Review bank transfer</DialogTitle>
            <DialogDescription>
              {amount != null && (
                <Amount value={providerData?.amount || amount} currency={currency ?? "NGN"} />
              )}
              {customerName && <span> · {customerName}</span>}
            </DialogDescription>
          </DialogHeader>
          <div className="min-w-0 space-y-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                FlurryPay status ·{" "}
                <strong className="capitalize">
                  {currentStatus.toLowerCase().replaceAll("_", " ")}
                </strong>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={statusQuery.isFetching}
                onClick={() => void statusQuery.refetch()}
              >
                <RefreshCwIcon
                  className={statusQuery.isFetching ? "size-3 animate-spin" : "size-3"}
                />
                {statusQuery.isFetching ? "Checking..." : "Recheck"}
              </Button>
            </div>
            {statusQuery.isPending ? (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
                <LoaderCircleIcon className="size-4 animate-spin text-primary" />
                Querying live payout switch status...
              </div>
            ) : statusQuery.isError ? (
              <div className="flex items-start gap-2 rounded-lg bg-destructive/10 p-3 text-xs text-destructive">
                <AlertCircleIcon className="mt-0.5 size-4 shrink-0" />
                <div>
                  <span className="font-semibold">Provider outcome unavailable</span>
                  <p className="mt-0.5 opacity-90">{statusQuery.error.message}</p>
                </div>
              </div>
            ) : providerData ? (
              <div className="space-y-2 text-xs">
                {traceRequired && !eligible && !statusQuery.isFetching && (
                  <div className="rounded-lg border p-3 text-sm" role="alert">
                    <strong>Manual refund unavailable</strong>
                    <p>
                      {!canReviewRefund
                        ? "Requires Super Admin, Executive, or Staff with Reverse transactions permission."
                        : providerData.canReviewTrace === undefined
                          ? "The API did not return manual refund eligibility. Check the deployed backend version."
                          : providerData.traceReviewReason ||
                            (!providerData.canReviewTrace
                              ? "The backend declined manual review without a reason. Check the deployed backend version."
                              : "The reference, status or wallet details changed. Recheck this withdrawal.")}
                    </p>
                  </div>
                )}
                <PayoutOutcome data={providerData} manualReview={eligible} />
                {providerData.checkedAt && (
                  <p className="text-muted-foreground">
                    Last checked ·{" "}
                    {new Date(providerData.checkedAt).toLocaleString("en-NG", {
                      timeZone: "Africa/Lagos",
                    })}{" "}
                    WAT
                  </p>
                )}
                <div className="flex flex-wrap justify-between gap-1 pt-1">
                  <span className="text-muted-foreground">Payout provider</span>
                  <strong className="uppercase">{providerData.provider || "Unknown"}</strong>
                </div>
                {providerData.providerReference && (
                  <p className="text-xs break-all">
                    Provider reference · {providerData.providerReference}
                  </p>
                )}
                {providerData.destination && (
                  <div className="space-y-0.5 rounded-lg border bg-background/80 px-3 py-2">
                    <span className="block text-[11px] text-muted-foreground">Destination:</span>
                    <div className="font-medium">
                      {providerData.destination.bankName || "Bank"}{" "}
                      <span className="font-mono text-muted-foreground">
                        {providerData.destination.accountNumber}
                      </span>
                    </div>
                    {providerData.destination.accountName && (
                      <div className="text-[11px] text-muted-foreground">
                        {providerData.destination.accountName}
                      </div>
                    )}
                  </div>
                )}

                {providerData.merchantTxRef && (
                  <p className="break-all">
                    Merchant reference ·{" "}
                    <span className="font-mono select-all">{providerData.merchantTxRef}</span>
                  </p>
                )}
              </div>
            ) : (
              <div className="py-4 text-center text-xs text-muted-foreground">
                Provider outcome unavailable. Recheck before taking action.
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              FlurryPay reference · <span className="font-mono select-all">{reference}</span>
            </p>
          </div>

          <DialogFooter className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:flex-wrap">
            {canResolve && (
              <>
                <Button
                  variant="destructive"
                  disabled={!canRefundAny}
                  className="h-auto min-h-9 gap-1.5 whitespace-normal sm:flex-auto"
                  onClick={() => {
                    setConfirmAction(eligible && !canRefund ? "trace" : "refund");
                  }}
                >
                  <RotateCcwIcon className="size-4" />
                  Refund to Customer Wallet
                </Button>

                <Button
                  variant="outline"
                  disabled={!delivered || providerData.status === "COMPLETED"}
                  className="h-auto min-h-9 gap-1.5 whitespace-normal sm:flex-auto"
                  onClick={() => {
                    setConfirmAction("delivered");
                  }}
                >
                  <CheckCircle2Icon className="size-4 text-emerald-600" />
                  {delivered && providerData.status === "COMPLETED"
                    ? "Delivered"
                    : "Mark Delivered"}
                </Button>
              </>
            )}

            <Button
              variant="ghost"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmation Step-up with 2FA for Refund */}
      <ConfirmActionDialog
        open={manual || confirmAction === "refund"}
        onOpenChange={(next) => {
          if (!next) setConfirmAction(null);
        }}
        title={
          manual ? "Confirm & refund to customer wallet" : "Refund Transfer to Customer Wallet"
        }
        acknowledgement={
          manual
            ? "I confirmed from the FalconPay response and status check that this transfer was not successful, the recipient was not paid, and no separate refund was issued."
            : undefined
        }
        target={
          <span className="font-mono font-semibold">
            {reference} (
            {manual && providerData?.wallet ? (
              <Amount value={providerData.wallet.debit} currency="NGN" />
            ) : amount ? (
              <Amount value={amount} currency={currency ?? "NGN"} />
            ) : (
              "Transfer"
            )}
            )
          </span>
        }
        impact="Both the principal amount and the transaction fee deducted when initiating this transfer will be returned to the customer's wallet balance. Use this after verifying on the provider switch that money was not delivered."
        confirmLabel="Refund Amount & Fee"
        tone="danger"
        reason={{
          required: true,
          minLength: 10,
          label: "Reason for refund",
          hint: "e.g. Provider confirmed failed delivery and returned funds",
        }}
        stepUp={{ twoFactor: true }}
        onConfirm={async (values) => {
          await refundMutation.mutateAsync({
            note: values.reason,
            twoFACode: values.twoFACode ?? "",
          });
        }}
      />

      {/* Confirmation Step-up with 2FA for Mark Delivered */}
      <ConfirmActionDialog
        open={confirmAction === "delivered"}
        onOpenChange={(next) => {
          if (!next) setConfirmAction(null);
        }}
        title="Mark Transfer as Delivered"
        target={<span className="font-mono font-semibold">{reference}</span>}
        impact="Records that the provider switch did deliver the payout to the recipient bank. The transaction status is updated to COMPLETED and no funds are moved."
        confirmLabel="Confirm Delivered"
        reason={{
          required: true,
          minLength: 10,
          label: "Confirmation reference",
          hint: "e.g. Verified session ID on Nomba portal, bank credit slip confirmed",
        }}
        stepUp={{ twoFactor: true }}
        onConfirm={async (values) => {
          await markDeliveredMutation.mutateAsync({
            note: values.reason,
            twoFACode: values.twoFACode ?? "",
          });
        }}
      />
    </>
  );
}
