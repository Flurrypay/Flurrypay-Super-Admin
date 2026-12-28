"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { XIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { TwoFactorField, validateTwoFactor } from "@/components/confirm/form-dialog";
import { Amount } from "@/components/format/amount";
import { DateTime } from "@/components/format/date-time";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAdmin } from "@/features/auth/admin-context";
import { isAdminOrSuperAdmin } from "@/features/auth/permissions";
import { AppError } from "@/lib/api/errors";

import type { GiveawayCampaignRecipient, GiveawayRecipient } from "./api";
import { createGiveawayCampaign, fetchGiveawayHistory } from "./api";
import { RecipientPicker } from "./recipient-picker";

const HISTORY_PAGE_SIZE = 10;

function fullName(user: { firstName: string; lastName: string; userName: string | null }) {
  const name = `${user.firstName} ${user.lastName}`.trim();
  return name || user.userName || "Unnamed customer";
}

function recipientStatus(recipient: GiveawayCampaignRecipient) {
  return recipient.status === "UNLOCKED"
    ? "Available for spending and withdrawal"
    : "Pending release";
}

export function GiveawaysView() {
  const canIssueCampaigns = isAdminOrSuperAdmin(useAdmin());
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [selected, setSelected] = useState<Map<string, GiveawayRecipient>>(new Map());
  const [amount, setAmount] = useState("");
  const [title, setTitle] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [twoFACode, setTwoFACode] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [historyOffset, setHistoryOffset] = useState(0);
  const [retryRequired, setRetryRequired] = useState(false);
  const idempotencyKey = useRef<string | null>(null);

  const history = useQuery({
    queryKey: ["giveaway-history", historyOffset],
    queryFn: ({ signal }) => fetchGiveawayHistory(HISTORY_PAGE_SIZE, historyOffset, signal),
  });

  const parsedAmount = Number(amount);
  const totalAmount = parsedAmount * selected.size;
  const amountValid =
    /^\d+(?:\.\d{1,2})?$/.test(amount) &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    parsedAmount <= 100_000;
  const formValid =
    !pending &&
    selected.size > 0 &&
    selected.size <= 100 &&
    amountValid &&
    Boolean(title.trim()) &&
    Boolean(password) &&
    /^\d{4,6}$/.test(pin.trim()) &&
    validateTwoFactor(twoFACode) === null &&
    confirmed;

  const create = useMutation({
    mutationFn: () =>
      createGiveawayCampaign({
        recipientIds: [...selected.keys()],
        amountPerUser: Math.round(parsedAmount * 100) / 100,
        title: title.trim(),
        idempotencyKey: (idempotencyKey.current ??= crypto.randomUUID()),
        password,
        pin: pin.trim(),
        twoFACode: twoFACode.trim(),
      }),
    onSuccess: async (campaign) => {
      toast.success(`Giveaway issued to ${campaign.recipientCount} customer(s).`);
      setSelected(new Map());
      setAmount("");
      setTitle("");
      setPassword("");
      setPin("");
      setTwoFACode("");
      setConfirmed(false);
      setRetryRequired(false);
      idempotencyKey.current = null;
      setHistoryOffset(0);
      await queryClient.invalidateQueries({ queryKey: ["giveaway-history"] });
    },
    onError: (error: unknown) => {
      if (
        !retryRequired &&
        error instanceof AppError &&
        error.statusCode !== undefined &&
        error.statusCode < 500
      ) {
        idempotencyKey.current = null;
        setRetryRequired(false);
      } else {
        setRetryRequired(true);
      }
      toast.error(error instanceof Error ? error.message : "Could not issue the giveaway.");
    },
  });

  const toggleRecipient = (recipient: GiveawayRecipient) => {
    if (!selected.has(recipient.userId) && selected.size >= 100) {
      toast.error("A campaign can include at most 100 customers.");
      return;
    }
    setSelected((current) => {
      const next = new Map(current);
      if (next.has(recipient.userId)) next.delete(recipient.userId);
      else next.set(recipient.userId, recipient);
      return next;
    });
    setConfirmed(false);
  };

  const historyTotal = history.data?.total ?? 0;
  const historyPage = Math.floor(historyOffset / HISTORY_PAGE_SIZE) + 1;
  const historyPages = Math.max(1, Math.ceil(historyTotal / HISTORY_PAGE_SIZE));

  return (
    <div className="grid gap-6">
      {canIssueCampaigns ? (
        <section
          aria-labelledby="giveaway-compose-heading"
          className="rounded-lg border bg-card p-5"
        >
          <div className="mb-5">
            <h2 id="giveaway-compose-heading" className="text-lg font-semibold">
              Create a giveaway
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Select up to 100 customers, choose a reward of no more than ₦100,000 per person, and
              explain the purpose they will see in their wallet activity.
            </p>
          </div>

          <form
            className="grid gap-5"
            onSubmit={(event) => {
              event.preventDefault();
            }}
          >
            <RecipientPicker
              selected={selected}
              disabled={retryRequired || create.isPending}
              onSelect={(next) => {
                setSelected(next);
                setConfirmed(false);
              }}
              onPending={(value) => {
                setPending(value);
                if (value) setConfirmed(false);
              }}
            />

            {selected.size > 0 && (
              <div className="grid gap-2">
                <div className="flex items-center justify-between">
                  <Label>Selected customers ({selected.size}/100)</Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={retryRequired || create.isPending}
                    onClick={() => {
                      setSelected(new Map());
                      setConfirmed(false);
                    }}
                  >
                    Clear selection
                  </Button>
                </div>
                <ul className="flex flex-wrap gap-2">
                  {[...selected.values()].map((recipient) => (
                    <li
                      key={recipient.userId}
                      className="flex items-center gap-1 rounded-full border bg-muted/40 py-1 pr-1 pl-3 text-xs"
                    >
                      <span className="break-all">
                        {fullName(recipient)} {recipient.userName && `@${recipient.userName}`} ·{" "}
                        {recipient.email}
                      </span>
                      <button
                        type="button"
                        className="rounded-full p-1 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                        disabled={retryRequired || create.isPending}
                        aria-label={`Remove ${fullName(recipient)}`}
                        onClick={() => {
                          toggleRecipient(recipient);
                        }}
                      >
                        <XIcon className="size-3.5" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid content-start gap-2">
                <Label htmlFor="giveaway-amount">Amount per customer (NGN)</Label>
                <Input
                  id="giveaway-amount"
                  type="number"
                  disabled={retryRequired || create.isPending}
                  min="0.01"
                  max="100000"
                  step="0.01"
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => {
                    setAmount(event.target.value);
                    setConfirmed(false);
                  }}
                  placeholder="e.g. 5000"
                />
                <p className="text-xs text-muted-foreground">Maximum ₦100,000 per customer.</p>
              </div>
              <div className="grid content-start gap-2">
                <Label htmlFor="giveaway-title">Purpose shown to customers</Label>
                <Textarea
                  id="giveaway-title"
                  value={title}
                  disabled={retryRequired || create.isPending}
                  maxLength={200}
                  rows={3}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    setConfirmed(false);
                  }}
                  placeholder="e.g. Flurrypay launch giveaway"
                />
                <p className="text-xs text-muted-foreground">{title.length}/200 characters</p>
              </div>
            </div>

            {selected.size > 0 && amountValid && (
              <div className="grid gap-1 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
                <p className="font-semibold">
                  Campaign total: <Amount value={totalAmount} currency="NGN" />
                </p>
                <p className="text-muted-foreground">
                  Each customer can spend or withdraw the credit immediately, subject to normal
                  wallet limits.
                </p>
                <label className="mt-2 flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    disabled={retryRequired || create.isPending}
                    onChange={(event) => {
                      setConfirmed(event.target.checked);
                    }}
                    className="mt-0.5 size-4 accent-primary"
                  />
                  <span>
                    I confirm {selected.size} customer(s) will each receive{" "}
                    <Amount value={parsedAmount} currency="NGN" /> for a campaign total of{" "}
                    <Amount value={totalAmount} currency="NGN" />.
                  </span>
                </label>
              </div>
            )}

            <div className="grid gap-4 border-t pt-4 sm:grid-cols-3">
              <div className="grid content-start gap-2">
                <Label htmlFor="giveaway-password">Your admin password</Label>
                <Input
                  id="giveaway-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                  }}
                />
              </div>
              <div className="grid content-start gap-2">
                <Label htmlFor="giveaway-pin">Transaction PIN</Label>
                <Input
                  id="giveaway-pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  value={pin}
                  maxLength={6}
                  onChange={(event) => {
                    setPin(event.target.value);
                  }}
                />
              </div>
              <div className="grid content-start gap-2">
                <TwoFactorField
                  id="giveaway-2fa"
                  value={twoFACode}
                  onChange={(value) => {
                    setTwoFACode(value.replace(/\D/g, "").slice(0, 6));
                  }}
                />
              </div>
            </div>
            {retryRequired && (
              <p role="alert" className="text-sm text-destructive">
                The request outcome could not be confirmed. Retry this unchanged campaign to safely
                check the same request; its idempotency key prevents duplicate credits.
              </p>
            )}
            <div className="flex justify-end">
              <Button
                type="button"
                loading={create.isPending}
                disabled={!formValid}
                onClick={() => {
                  create.mutate();
                }}
              >
                Issue giveaway credits
              </Button>
            </div>
          </form>
        </section>
      ) : (
        <p className="rounded-lg border bg-card p-5 text-sm text-muted-foreground" role="status">
          Giveaway history is read-only. Admins and the Super Admin can create or issue reward
          credits.
        </p>
      )}

      <section aria-labelledby="giveaway-history-heading" className="rounded-lg border bg-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="giveaway-history-heading" className="text-lg font-semibold">
              Giveaway history
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Campaign totals, credited customers and each deposit’s status.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void history.refetch()}
            loading={history.isFetching}
          >
            Refresh history
          </Button>
        </div>
        {history.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {history.error instanceof Error ? history.error.message : "Could not load history."}
          </p>
        ) : history.isLoading ? (
          <p className="py-4 text-sm text-muted-foreground">Loading campaigns…</p>
        ) : history.data?.rows.length ? (
          <div className="grid gap-3">
            {history.data.rows.map((campaign) => (
              <details key={campaign.id} className="rounded-md border">
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 p-3">
                  <span className="grid">
                    <span className="font-medium">{campaign.title}</span>
                    <span className="text-xs text-muted-foreground">
                      <DateTime value={campaign.createdAt} format="datetime" /> ·{" "}
                      {campaign.recipientCount} customer(s)
                    </span>
                  </span>
                  <span className="grid justify-items-end text-sm">
                    <Amount value={campaign.totalAmount} currency="NGN" />
                    <span className="text-xs text-muted-foreground">
                      <Amount value={campaign.amountPerUser} currency="NGN" /> each
                    </span>
                  </span>
                </summary>
                <div className="overflow-x-auto border-t">
                  <table className="w-full min-w-[36rem] text-left text-sm">
                    <thead className="bg-muted/40 text-xs text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">Customer</th>
                        <th className="px-3 py-2 font-medium">Credit</th>
                        <th className="px-3 py-2 font-medium">Status</th>
                        <th className="px-3 py-2 font-medium">Reference</th>
                      </tr>
                    </thead>
                    <tbody>
                      {campaign.recipients.map((recipient) => (
                        <tr key={recipient.id} className="border-t">
                          <td className="px-3 py-2">{fullName(recipient)}</td>
                          <td className="px-3 py-2">
                            <Amount value={recipient.amountNaira} currency="NGN" />
                          </td>
                          <td className="px-3 py-2">{recipientStatus(recipient)}</td>
                          <td className="px-3 py-2 font-mono text-xs">{recipient.reference}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            ))}
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">
                Page {historyPage} of {historyPages}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={historyOffset === 0}
                  onClick={() => {
                    setHistoryOffset(Math.max(0, historyOffset - HISTORY_PAGE_SIZE));
                  }}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={historyOffset + HISTORY_PAGE_SIZE >= historyTotal}
                  onClick={() => {
                    setHistoryOffset(historyOffset + HISTORY_PAGE_SIZE);
                  }}
                >
                  Next
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <p className="py-4 text-sm text-muted-foreground">No giveaway campaigns yet.</p>
        )}
      </section>
    </div>
  );
}
