import { z } from "zod";

import { adminApi } from "@/lib/api/admin-client";
import { adminPaths } from "@/lib/api/admin-paths";

const base = `${adminPaths.core}/giveaways`;

const recipientSchema = z.object({
  userId: z.string(),
  firstName: z.string().catch(""),
  lastName: z.string().catch(""),
  userName: z.string().nullable(),
  email: z.string(),
  phoneNumber: z.string().nullable().optional().catch(null),
  level: z.coerce.number().optional().catch(undefined),
  isConfirmed: z.boolean().optional().catch(undefined),
  hasVerifiedBVN: z.boolean().optional().catch(undefined),
  hasVerifiedNIN: z.boolean().optional().catch(undefined),
});
export type GiveawayRecipient = z.output<typeof recipientSchema>;

const campaignRecipientSchema = z.object({
  id: z.string(),
  userId: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  userName: z.string().nullable(),
  reference: z.string(),
  amountNaira: z.coerce.number(),
  status: z.enum(["LOCKED", "UNLOCKED"]),
  createdAt: z.string(),
  unlockedAt: z.string().nullable(),
});
export type GiveawayCampaignRecipient = z.output<typeof campaignRecipientSchema>;

const campaignSchema = z.object({
  id: z.string(),
  title: z.string(),
  amountPerUser: z.coerce.number(),
  totalAmount: z.coerce.number(),
  recipientCount: z.coerce.number(),
  createdAt: z.string(),
  recipients: z.array(campaignRecipientSchema),
});
export type GiveawayCampaign = z.output<typeof campaignSchema>;

const ineligibleRecipientSchema = recipientSchema.extend({
  reasons: z.array(z.string()).catch([]),
});
export type IneligibleGiveawayRecipient = z.output<typeof ineligibleRecipientSchema>;

export function searchGiveawayRecipients(search: string | string[], signal?: AbortSignal) {
  return adminApi.post(
    `${base}/recipients/search`,
    typeof search === "string" ? { search } : { identifiers: search },
    {
      schema: z
        .object({ message: z.string(), data: z.array(recipientSchema) })
        .transform(({ data }) => data),
      signal,
    },
  );
}

export function lookupGiveawayRecipients(search: string, signal?: AbortSignal) {
  return adminApi.post(
    `${base}/recipients/search`,
    { search },
    {
      schema: z
        .object({
          message: z.string(),
          data: z.array(recipientSchema),
          ineligible: z.array(ineligibleRecipientSchema).optional().catch([]),
        })
        .transform(({ data, ineligible }) => ({ data, ineligible: ineligible ?? [] })),
      signal,
    },
  );
}

export function fetchGiveawayHistory(limit: number, offset: number, signal?: AbortSignal) {
  return adminApi.get(base, {
    query: { limit, offset },
    schema: z
      .object({
        message: z.string(),
        data: z.object({ rows: z.array(campaignSchema), total: z.coerce.number() }),
      })
      .transform(({ data }) => data),
    signal,
  });
}

export function createGiveawayCampaign(input: {
  recipientIds: string[];
  amountPerUser: number;
  title: string;
  idempotencyKey: string;
  password: string;
  pin: string;
  twoFACode: string;
}) {
  return adminApi.post(base, input, {
    schema: z.object({ message: z.string(), data: campaignSchema }).transform(({ data }) => data),
  });
}
