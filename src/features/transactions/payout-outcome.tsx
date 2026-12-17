import { Amount } from "@/components/format/amount";
import type { ProviderStatus } from "@/features/operations/api";

export function PayoutOutcome({ data }: { data: ProviderStatus }) {
  const { wallet, providerStatus, lookupState, providerMessage } = data;
  const stopped = lookupState === "NOT_SENT" && providerStatus === "NOT_FOUND";
  const failed = ["FAILED", "REVERSED"].includes(providerStatus);
  const paid = providerStatus === "SUCCESS";
  const conflict = paid && (data.reversedAt || wallet?.hasNonFeeCredit);
  const title = conflict
    ? "Delivery confirmed with a possible wallet refund. Review immediately."
    : paid
      ? "Provider confirmed delivery"
      : failed
        ? "Bank transfer failed"
        : providerStatus === "NOT_FOUND"
          ? stopped
            ? "Transfer stopped before submission"
            : "No payout record for this reference"
          : lookupState === "UNAVAILABLE"
            ? "Provider check unavailable"
            : lookupState === "CONFLICT"
              ? "Conflicting payout records"
              : lookupState === "MATCHED"
                ? "Provider is processing the payout"
                : "Awaiting provider confirmation";
  const action = conflict
    ? "Compare the settlement record with the wallet ledger. Do not refund or resend."
    : wallet?.refund === "CONFLICT"
      ? "Credits exceed the debit. Review the ledger immediately."
      : paid
        ? ""
        : stopped
          ? data.canRefund
            ? "FlurryPay did not send or queue this payout. The wallet debit is eligible for refund."
            : "FlurryPay did not submit the payout. Check the original debit and any existing refunds."
          : providerStatus === "NOT_FOUND"
            ? "The provider returned no record for this reference. Refund blocked. Ask the provider to trace the merchant reference and verify whether the bank was paid."
            : wallet?.refund === "FULL"
              ? "The full debit has been credited back. Do not refund again."
              : data.reversedAt
                ? "A reversal was recorded. Verify the wallet entries before taking further action."
                : failed && data.canRefund
                  ? "Settlement returned. Review the wallet debit before approving a refund."
                  : failed && data.settlementDebited !== false
                    ? "Settlement return is unconfirmed. Request a settlement trace before refunding."
                    : failed
                      ? "Review the existing wallet entries and transfer status before taking further action."
                      : "Recheck the provider status before refunding or resending.";
  return (
    <div
      role="status"
      className="grid gap-2 rounded-lg border bg-background/80 p-3 text-xs leading-relaxed"
    >
      <strong className={failed || conflict ? "text-destructive" : ""}>{title}</strong>
      {providerStatus !== "NOT_FOUND" && (
        <p className="break-words">
          {providerMessage || (failed ? "The provider supplied no specific failure reason." : "")}
        </p>
      )}
      {data.rawStatus && lookupState === "MATCHED" && <p>Provider status · {data.rawStatus}</p>}
      {data.providerStatusCode && <p>Provider code · {data.providerStatusCode}</p>}
      <p>
        Provider settlement ·{" "}
        {stopped
          ? "No submission"
          : data.settlementDebited == null
            ? "No settlement result provided"
            : data.settlementDebited
              ? "Debited"
              : "No net debit"}
      </p>
      {wallet ? (
        <>
          <p>
            Wallet debit · <Amount value={wallet.debit} currency="NGN" />
          </p>
          <p>
            Wallet refund ·{" "}
            {wallet.refund === "NONE" ? (
              "No linked credit recorded"
            ) : (
              <>
                <Amount value={wallet.credited} currency="NGN" /> ({wallet.refund.toLowerCase()})
              </>
            )}
          </p>
        </>
      ) : (
        <p>Wallet debit and refund could not be verified.</p>
      )}
      {action && <p className="font-medium">{action}</p>}
    </div>
  );
}
