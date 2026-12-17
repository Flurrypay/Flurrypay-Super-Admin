"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2Icon,
  FlagIcon,
  FlagOffIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SearchXIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmActionDialog } from "@/components/confirm/confirm-action-dialog";
import { Amount } from "@/components/format/amount";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/states/empty-state";
import { ErrorState } from "@/components/states/error-state";
import { Freshness } from "@/components/states/freshness";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useHasPermission } from "@/features/auth/admin-context";
import { reverseTransaction } from "@/features/operations/api";

import { fetchTransactionByReference, isFlagged, type Transaction } from "./api";
import { ClearFlagDialog, FlagTransactionDialog, ResolveDepositDialog } from "./flag-dialogs";
import { transactionTypeLabel } from "./labels";
import { ResolvePendingDialog } from "./resolve-pending-dialog";
import { TransactionDetails } from "./transaction-details";

function resolveRefundableNaira(tx: Transaction): number {
  const meta = tx.metadata ?? {};
  const charge = meta.charge as { totalDebitNaira?: number } | undefined;
  const metaTotal = Number(charge?.totalDebitNaira ?? meta.totalDebitNaira ?? meta.totalDebit ?? 0);
  const currency = (tx.currency ?? "").toUpperCase();
  const fromCurrency = (tx.fromCurrency ?? "").toUpperCase();
  if (currency !== "NGN" && currency !== "") {
    const fromNgn = fromCurrency === "NGN" ? Number(tx.fromAmount ?? 0) : 0;
    const metaNgn = Number(meta.nairaAmount ?? meta.fiatAmount ?? 0);
    return Math.max(
      Number.isFinite(metaTotal) ? metaTotal : 0,
      Number.isFinite(fromNgn) ? fromNgn : 0,
      Number.isFinite(metaNgn) ? metaNgn : 0,
    );
  }
  const base = Number(tx.amount ?? 0) + Number(tx.fee ?? 0);
  return metaTotal > 0 ? Math.max(metaTotal, base) : base;
}

export function TransactionPage({ reference }: { reference: string }) {
  const queryClient = useQueryClient();
  const canViewUsers = useHasPermission("users.view");
  const canManageUsers = useHasPermission("users.manage");
  const canFlag = useHasPermission("compliance.review");
  const canReverse = useHasPermission("transactions.reverse");
  const [flagDialog, setFlagDialog] = useState<"raise" | "clear" | null>(null);
  const [resolveOpen, setResolveOpen] = useState(false);
  const [resolvePendingOpen, setResolvePendingOpen] = useState(false);
  const [reverseOpen, setReverseOpen] = useState(false);
  const result = useQuery({
    queryKey: ["transaction", reference],
    queryFn: ({ signal }) => fetchTransactionByReference(reference, signal),
  });

  const reverseMutation = useMutation({
    mutationFn: reverseTransaction,
    onSuccess: async () => {
      toast.success("Transaction reversed and customer wallet refunded");
      setReverseOpen(false);
      await Promise.all([
        result.refetch(),
        queryClient.invalidateQueries({ queryKey: ["reversal-candidates"] }),
        queryClient.invalidateQueries({ queryKey: ["transactions"] }),
        queryClient.invalidateQueries({ queryKey: ["audit-log"] }),
      ]);
    },
  });

  const crumbs = (
    <Breadcrumbs items={[{ label: "Transactions", href: "/transactions" }, { label: reference }]} />
  );

  if (result.isPending) {
    return (
      <div className="grid max-w-3xl gap-4">
        {crumbs}
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-48" />
        <Skeleton className="h-32" />
      </div>
    );
  }

  if (result.isError) {
    return (
      <>
        {crumbs}
        <ErrorState
          error={result.error}
          subject="this transaction"
          onRetry={() => void result.refetch()}
        />
      </>
    );
  }

  const tx = result.data;
  if (!tx) {
    return (
      <>
        {crumbs}
        <EmptyState
          icon={SearchXIcon}
          title="Transaction not found"
          description={`No transaction has the reference ${reference}. Check the reference, or search the ledger.`}
        />
      </>
    );
  }

  return (
    <div className="grid max-w-3xl gap-2">
      <PageHeader
        eyebrow={crumbs}
        title={transactionTypeLabel(tx.transactionType)}
        description={tx.reference ?? tx.id}
        actions={
          <>
            <Freshness
              updatedAt={result.dataUpdatedAt}
              isFetching={result.isFetching}
              onRefresh={() => void result.refetch()}
            />
            {canManageUsers &&
              (tx.status === "ON_HOLD" || tx.metadata?.holdReason === "NAME_MISMATCH") &&
              !tx.metadata?.resolved && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setResolveOpen(true);
                  }}
                  className="bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  <CheckCircle2Icon aria-hidden className="mr-1.5 size-4" />
                  Resolve &amp; Credit
                </Button>
              )}
            {(tx.status === "PENDING" || tx.status === "PROCESSING") && !tx.reversedAt && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setResolvePendingOpen(true);
                }}
                className="bg-primary text-primary-foreground"
              >
                <RefreshCwIcon aria-hidden className="mr-1.5 size-4" />
                Resolve Transfer
              </Button>
            )}
            {canReverse &&
              (tx.status === "FAILED" || tx.status === "CANCELLED") &&
              !tx.reversedAt &&
              tx.reference &&
              resolveRefundableNaira(tx) > 0 && (
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    setReverseOpen(true);
                  }}
                >
                  <RotateCcwIcon aria-hidden className="mr-1.5 size-4" />
                  Reverse &amp; Refund
                </Button>
              )}
            {canFlag &&
              (isFlagged(tx) ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setFlagDialog("clear");
                  }}
                >
                  <FlagOffIcon aria-hidden />
                  Clear flag
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setFlagDialog("raise");
                  }}
                >
                  <FlagIcon aria-hidden />
                  Flag for review
                </Button>
              ))}
          </>
        }
      />
      <TransactionDetails tx={tx} canViewUsers={canViewUsers} />
      <ResolveDepositDialog tx={tx} open={resolveOpen} onOpenChange={setResolveOpen} />
      <ResolvePendingDialog
        localStatus={tx.status}
        reference={tx.reference ?? tx.id}
        amount={tx.amount}
        currency={tx.currency}
        customerName={
          tx.user ? `${tx.user.firstName} ${tx.user.lastName}`.trim() || tx.user.email : undefined
        }
        open={resolvePendingOpen}
        onOpenChange={setResolvePendingOpen}
        onSuccess={() => void result.refetch()}
      />
      {canReverse && tx.reference && (
        <ConfirmActionDialog
          open={reverseOpen}
          onOpenChange={setReverseOpen}
          title="Reverse & refund failed transaction"
          target={
            <span className="grid">
              <span className="font-mono text-xs">{tx.reference}</span>
              <span className="text-sm font-medium">
                <Amount value={resolveRefundableNaira(tx)} currency="NGN" /> →{" "}
                {tx.user?.email ?? tx.userId}
              </span>
            </span>
          }
          impact="Credits the debited Naira back to the customer's wallet and records this transaction as reversed so it cannot be refunded twice. Only confirm after verifying the customer's balance was debited and never returned."
          confirmLabel="Refund customer wallet"
          tone="danger"
          reason={{
            required: true,
            minLength: 5,
            hint: "Shown to the customer and recorded in the audit log.",
          }}
          stepUp={{ password: true, twoFactor: true }}
          onConfirm={({ reason, password, twoFACode }) =>
            reverseMutation.mutateAsync({
              reference: tx.reference ?? reference,
              reason,
              confirmedNotAlreadyRefunded: true,
              password: password ?? "",
              twoFACode: twoFACode ?? "",
            })
          }
        />
      )}
      {canFlag && (
        <>
          <FlagTransactionDialog
            tx={tx}
            open={flagDialog === "raise"}
            onOpenChange={(next) => {
              if (!next) setFlagDialog(null);
            }}
          />
          <ClearFlagDialog
            tx={tx}
            open={flagDialog === "clear"}
            onOpenChange={(next) => {
              if (!next) setFlagDialog(null);
            }}
          />
        </>
      )}
    </div>
  );
}
