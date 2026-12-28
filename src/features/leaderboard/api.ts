import { z } from "zod";

import { adminApi } from "@/lib/api/admin-client";
import { adminPaths } from "@/lib/api/admin-paths";
import { decimal, nullableString } from "@/lib/api/schema-helpers";

export const LEADERBOARD_PERIODS = ["daily", "weekly", "monthly", "all-time"] as const;
export type LeaderboardPeriod = (typeof LEADERBOARD_PERIODS)[number];

const periodRangeSchema = z.object({
  startDate: nullableString,
  endDate: z.string(),
  timeZone: z.string(),
});

const pageMeta = {
  total: z.coerce.number().catch(0),
  period: z.enum(LEADERBOARD_PERIODS),
  range: periodRangeSchema,
};

const customerRowSchema = z.object({
  userId: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  userName: nullableString,
  volumeNgn: decimal,
  transactionCount: z.coerce.number().catch(0),
  totalReferredCount: z.coerce.number().catch(0),
  activeReferralsCount: z.coerce.number().catch(0),
  referralEarnedNgn: decimal.catch("0"),
  referralCreditedNgn: decimal.catch("0"),
  referralPendingNgn: decimal.catch("0"),
});
export type CustomerLeaderboardRow = z.output<typeof customerRowSchema>;

const creatorRowSchema = z.object({
  userId: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  userName: nullableString,
  referralCount: z.coerce.number().catch(0),
  totalReferredCount: z.coerce.number().catch(0),
  activeReferredCustomers: z.coerce.number().catch(0),
  transactionCount: z.coerce.number().catch(0),
  volumeNgn: decimal,
  referralEarnedNgn: decimal.catch("0"),
  referralCreditedNgn: decimal.catch("0"),
  referralPendingNgn: decimal.catch("0"),
});
export type CreatorLeaderboardRow = z.output<typeof creatorRowSchema>;

const staffRowSchema = z.object({
  adminId: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  userName: nullableString,
  role: z.string(),
  approvedCount: z.coerce.number().catch(0),
  rejectedCount: z.coerce.number().catch(0),
  supportReplies: z.coerce.number().catch(0),
});
export type StaffLeaderboardRow = z.output<typeof staffRowSchema>;

const customerPageSchema = z.object({
  rows: z.array(customerRowSchema),
  ...pageMeta,
});
const creatorPageSchema = z.object({
  rows: z.array(creatorRowSchema),
  ...pageMeta,
});
const staffPageSchema = z.object({
  rows: z.array(staffRowSchema),
  ...pageMeta,
  qualityTrackingAvailable: z.boolean(),
});

export type CustomerLeaderboard = z.output<typeof customerPageSchema>;
export type CreatorLeaderboard = z.output<typeof creatorPageSchema>;
export type StaffLeaderboard = z.output<typeof staffPageSchema>;

const financial = adminPaths.financial;

export function fetchCustomerLeaderboard(
  query: {
    period: LeaderboardPeriod;
    limit: number;
    offset: number;
    search?: string;
    sortBy: string;
    sortOrder: "asc" | "desc";
  },
  signal?: AbortSignal,
) {
  return adminApi.get(`${financial}/leaderboards/customers`, {
    query,
    schema: z
      .object({ message: z.string(), data: customerPageSchema })
      .transform(({ data }) => data),
    signal,
  });
}

export function fetchCreatorLeaderboard(
  query: {
    period: LeaderboardPeriod;
    limit: number;
    offset: number;
    search?: string;
    sortBy: string;
    sortOrder: "asc" | "desc";
  },
  signal?: AbortSignal,
) {
  return adminApi.get(`${financial}/leaderboards/creators`, {
    query,
    schema: z
      .object({ message: z.string(), data: creatorPageSchema })
      .transform(({ data }) => data),
    signal,
  });
}

export function fetchStaffLeaderboard(
  query: {
    period: LeaderboardPeriod;
    limit: number;
    offset: number;
    search?: string;
    sortBy: string;
    sortOrder: "asc" | "desc";
  },
  signal?: AbortSignal,
) {
  return adminApi.get(`${financial}/leaderboards/staff`, {
    query,
    schema: z.object({ message: z.string(), data: staffPageSchema }).transform(({ data }) => data),
    signal,
  });
}

const overviewSchema = z.object({
  period: z.enum(LEADERBOARD_PERIODS),
  customers: customerPageSchema,
  creators: creatorPageSchema,
  staff: staffPageSchema,
});

export type LeaderboardOverview = z.output<typeof overviewSchema>;

export function fetchLeaderboardOverview(period: LeaderboardPeriod, signal?: AbortSignal) {
  return adminApi.get(`${financial}/leaderboards/overview`, {
    query: { period },
    schema: z.object({ message: z.string(), data: overviewSchema }).transform(({ data }) => data),
    signal,
  });
}

const creatorCandidateSchema = z.object({
  userId: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  userName: nullableString,
});
export type CreatorCandidate = z.output<typeof creatorCandidateSchema>;

export function searchCreatorCandidates(search: string, signal?: AbortSignal) {
  return adminApi.get(`${financial}/leaderboards/creator-candidates`, {
    query: { search },
    schema: z
      .object({ message: z.string(), data: z.array(creatorCandidateSchema) })
      .transform(({ data }) => data),
    signal,
  });
}

export function updateCreatorDesignation(userId: string, isCreator: boolean) {
  return adminApi.patch(
    `${financial}/leaderboards/creators/${userId}`,
    { isCreator },
    {
      schema: z
        .object({
          message: z.string(),
          data: z.object({
            userId: z.string(),
            isCreator: z.boolean(),
            changed: z.boolean(),
          }),
        })
        .transform(({ data }) => data),
    },
  );
}
