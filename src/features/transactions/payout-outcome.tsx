import { Amount } from "@/components/format/amount";
import type { ProviderStatus } from "@/features/operations/api";

export function PayoutOutcome({
  data,
  manualReview,
}: {
  data: ProviderStatus;
  manualReview?: boolean;
}) {
  const { wallet, providerStatus, lookupState, providerMessage } = data;
  const stopped = lookupState === "NOT_SENT" && providerStatus === "NOT_FOUND";
  const failed = ["FAILED", "REVERSED"].includes(providerStatus);
  const paid = providerStatus === "SUCCESS";
  const conflict = paid && (data.reversedAt || wallet?.hasNonFeeCredit);
  if (providerStatus === "NOT_FOUND" && !stopped) {
    const provider =
      data.provider.toLowerCase() === "falconpay" ? "FalconPay" : data.provider || "The provider";
    return (
      <section role="status" className="overflow-hidden rounded-xl border text-sm">
        <div className="space-y-1 bg-amber-500/10 p-4">
          <h3 className="text-base font-semibold">
            {manualReview ? "Manual refund requires FalconPay confirmation" : "Refund blocked"}
          </h3>
          <p>
            {provider} found no matching transfer. We cannot tell whether the recipient received the
            money.
          </p>
        </div>
        <dl className="divide-y px-4">
          <div className="flex flex-wrap justify-between gap-2 py-3">
            <dt className="text-muted-foreground">Debited from wallet</dt>
            <dd className="font-semibold">
              {wallet ? <Amount value={wallet.debit} currency="NGN" /> : "Unable to verify"}
            </dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2 py-3">
            <dt className="text-muted-foreground">Refund recorded</dt>
            <dd className="font-semibold">
              {!wallet ? (
                "Unable to verify"
              ) : wallet.refund === "NONE" ? (
                data.reversedAt ? (
                  "Reversal marked, credit missing"
                ) : (
                  "No"
                )
              ) : (
                <>
                  <Amount value={wallet.credited} currency="NGN" /> ({wallet.refund.toLowerCase()})
                </>
              )}
            </dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2 py-3">
            <dt className="text-muted-foreground">Recipient paid?</dt>
            <dd className="font-semibold">Unknown</dd>
          </div>
          <div className="space-y-1 py-3">
            <dt className="text-muted-foreground">Original payout request</dt>
            <dd className="font-medium">
              {data.submission || "No submission result saved for this transfer."}
            </dd>
          </div>
          <div className="space-y-1 py-3">
            <dt className="text-muted-foreground">Bank session ID</dt>
            <dd className="font-medium break-all">{data.bankSessionId || "None recorded"}</dd>
            {!data.providerReference && <dd>No provider transaction ID available.</dd>}
          </div>
        </dl>
        <div className="space-y-1 border-t bg-muted/30 p-4">
          <h4 className="font-semibold">Next step</h4>
          <p>
            Ask {provider} to trace the merchant reference and confirm whether the bank credited the
            recipient.{" "}
            {wallet?.refund === "FULL"
              ? "The wallet already received the full debit."
              : "Refunding now could pay the customer twice."}
          </p>
        </div>
      </section>
    );
  }
  const title = conflict
    ? "Delivery confirmed with a possible wallet refund. Review immediately."
    : paid
      ? "Provider confirmed delivery"
      : failed
        ? "Bank transfer failed"
        : stopped
          ? "Transfer stopped before submission"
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
      {data.submission && <p>Original payout request · {data.submission}</p>}
      {data.bankSessionId && <p className="break-all">Bank session ID · {data.bankSessionId}</p>}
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
