import { z } from "zod";

import { adminApi } from "@/lib/api/admin-client";
import { adminPaths } from "@/lib/api/admin-paths";
import { decimal, nullableString, timestamp } from "@/lib/api/schema-helpers";

const messageSchema = z.object({ message: z.string().catch("") });

export const providerStatusSchema = z.object({
  reference: z.string(),
  transactionId: z.string().optional(),
  amount: z.number().catch(0),
  status: z.string().catch(""),
  reversedAt: nullableString,
  provider: z.string().catch(""),
  merchantTxRef: nullableString.optional(),
  lookupState: nullableString.optional(),
  wallet: z
    .object({
      debit: z.number(),
      credited: z.number(),
      refund: z.enum(["NONE", "PARTIAL", "FULL", "CONFLICT"]),
      hasNonFeeCredit: z.boolean(),
    })
    .nullish(),
  providerStatus: z.string().catch(""),
  rawStatus: nullableString.optional(),
  providerMessage: nullableString.optional(),
  settlementDebited: z.boolean().nullish().catch(null),
  providerReference: nullableString.optional(),
  bankSessionId: nullableString.optional(),
  submission: nullableString.optional(),
  recordedFailureMessage: nullableString.optional(),
  recordedFailureCode: nullableString.optional(),
  recordedHttpStatus: z.number().nullish().optional(),
  recordedProviderResponse: z.unknown().optional(),
  checkedAt: nullableString.optional(),
  providerStatusCode: nullableString.optional(),
  canReviewTrace: z.boolean().optional().catch(undefined),
  traceReviewReason: nullableString.optional(),
  canRefund: z.boolean().catch(false),
  customer: z
    .object({
      id: z.string().catch(""),
      name: z.string().catch(""),
      email: nullableString.optional(),
      walletBalance: z.number().catch(0),
    })
    .optional(),
  destination: z
    .object({
      bankName: nullableString.optional(),
      accountNumber: nullableString.optional(),
      accountName: nullableString.optional(),
    })
    .optional(),
  recommendedAction: z.string().catch(""),
});
export type ProviderStatus = z.output<typeof providerStatusSchema>;

/** Real-time ground truth query against the active payout provider switch. */
export function checkProviderStatus(reference: string, signal?: AbortSignal) {
  return adminApi.get(`${adminPaths.recovery}/${encodeURIComponent(reference)}/check-status`, {
    schema: z.object({ data: providerStatusSchema }).transform((v) => v.data),
    signal,
  });
}

/** The provider did deliver it: corrects the status, moves no money (company withdrawal permission + 2FA). */
export function markPayoutDelivered(reference: string, input: { note: string; twoFACode: string }) {
  return adminApi.post(`${adminPaths.recovery}/${encodeURIComponent(reference)}/delivered`, input, {
    schema: messageSchema,
  });
}

/** The provider never sent it: returns the principal to the customer (company withdrawal permission + 2FA). */
export function refundPayout(reference: string, input: { note: string; twoFACode: string }) {
  return adminApi.post(`${adminPaths.recovery}/${encodeURIComponent(reference)}/refund`, input, {
    schema: messageSchema,
  });
}

/* ─── Failed-transaction reversals (super admin) ─────────────────────────── */

export const reversalCandidateSchema = z.object({
  reference: z.string(),
  userid: z.string(),
  type: z.string().catch(""),
  amount: decimal,
  fee: decimal.optional().catch("0"),
  principal: decimal.optional(),
  currency: nullableString,
  createdat: timestamp,
  email: nullableString,
  firstname: nullableString,
  /** Predates refund tracking: someone must confirm the customer was never refunded. */
  reversalStatusUnknown: z.boolean().catch(false),
  note: nullableString,
});
export type ReversalCandidate = z.output<typeof reversalCandidateSchema>;

export function fetchReversalCandidates(sinceDays: number, signal?: AbortSignal) {
  return adminApi.get(`${adminPaths.core}/reversal-candidates`, {
    query: { sinceDays },
    schema: z.object({ data: z.array(reversalCandidateSchema) }).transform((v) => v.data),
    signal,
    timeoutMs: 45_000,
  });
}

export interface ReverseInput {
  reference: string;
  /** Shown to the customer. */
  reason: string;
  confirmedNotAlreadyRefunded: boolean;
  password: string;
  twoFACode: string;
}

/** Returns the money to the customer. The API answers 409 when it declines (e.g. already refunded). */
export function reverseTransaction(input: ReverseInput) {
  return adminApi.post(`${adminPaths.core}/reverse-transaction`, input, { schema: messageSchema });
}

export function refundAfterTrace(
  reference: string,
  input: {
    caseId?: string;
    amount: number;
    note: string;
    confirmedUnpaid: true;
    twoFACode: string;
  },
) {
  return adminApi.post(
    `${adminPaths.recovery}/${encodeURIComponent(reference)}/trace-refund`,
    input,
    {
      schema: messageSchema,
    },
  );
}
