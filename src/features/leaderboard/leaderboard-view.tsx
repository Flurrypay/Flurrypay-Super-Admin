"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheckIcon,
  CircleUserRoundIcon,
  MedalIcon,
  SearchIcon,
  TrophyIcon,
  UserPlusIcon,
  UserRoundXIcon,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { parseAsStringLiteral, useQueryStates } from "nuqs";
import type { ReactNode } from "react";
import { useMemo, useState } from "react";

import { DataTable } from "@/components/data-table/data-table";
import { Pagination } from "@/components/data-table/pagination";
import type { DataColumn, SortState } from "@/components/data-table/types";
import { useTableUrlState } from "@/components/data-table/use-table-url-state";
import { SearchInput } from "@/components/filters/search-input";
import { Amount } from "@/components/format/amount";
import { DateTime } from "@/components/format/date-time";
import { ErrorState } from "@/components/states/error-state";
import { Freshness } from "@/components/states/freshness";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAdmin } from "@/features/auth/admin-context";
import { isSuperAdmin } from "@/features/auth/permissions";

import {
  type CreatorCandidate,
  type CreatorLeaderboardRow,
  type CustomerLeaderboardRow,
  fetchCreatorLeaderboard,
  fetchCustomerLeaderboard,
  fetchLeaderboardOverview,
  fetchStaffLeaderboard,
  LEADERBOARD_PERIODS,
  type LeaderboardPeriod,
  searchCreatorCandidates,
  type StaffLeaderboardRow,
  updateCreatorDesignation,
} from "./api";

const TABS = ["all", "customers", "creators", "staff"] as const;
type LeaderboardTab = (typeof TABS)[number];

function isLeaderboardTab(value: string): value is LeaderboardTab {
  return (TABS as readonly string[]).includes(value);
}

function isLeaderboardPeriod(value: string): value is LeaderboardPeriod {
  return (LEADERBOARD_PERIODS as readonly string[]).includes(value);
}

const PERIOD_OPTIONS: { value: LeaderboardPeriod; label: string }[] = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "all-time", label: "All time" },
];

const SORT_KEYS = [
  "volumeNgn",
  "transactionCount",
  "referralCount",
  "totalReferredCount",
  "referralEarnedNgn",
  "referralCreditedNgn",
  "referralPendingNgn",
  "activeReferredCustomers",
  "kycDecisions",
  "approvedCount",
  "rejectedCount",
  "supportReplies",
] as const;

const CUSTOMER_SORT_KEYS = new Set([
  "volumeNgn",
  "transactionCount",
  "totalReferredCount",
  "referralEarnedNgn",
  "referralCreditedNgn",
  "referralPendingNgn",
]);

const CREATOR_SORT_KEYS = new Set([
  "volumeNgn",
  "referralCount",
  "totalReferredCount",
  "activeReferredCustomers",
  "transactionCount",
  "referralEarnedNgn",
  "referralCreditedNgn",
  "referralPendingNgn",
]);

const TAB_LABELS: Record<LeaderboardTab, string> = {
  all: "All",
  customers: "Customers",
  creators: "Creators",
  staff: "Staff",
};

function displayName(row: {
  firstName: string;
  lastName: string;
  userName: string | null;
}): string {
  const name = `${row.firstName} ${row.lastName}`.trim();
  return name || row.userName || "Unnamed account";
}

function userCell(row: {
  userId?: string;
  firstName: string;
  lastName: string;
  userName: string | null;
}) {
  const content = (
    <span className="grid leading-tight">
      <span className="font-medium group-hover:underline">{displayName(row)}</span>
      {row.userName && <span className="text-xs text-muted-foreground">@{row.userName}</span>}
    </span>
  );
  if (!row.userId) return content;
  return (
    <Link href={`/users/${row.userId}?tab=referrals` as Route} className="group inline-grid">
      {content}
    </Link>
  );
}

function useLeaderboardTableState(defaultSort: SortState) {
  return useTableUrlState({ sortKeys: SORT_KEYS, defaultSort });
}

function periodRangeText(range: { startDate: string | null; endDate: string; timeZone: string }) {
  if (!range.startDate) return `All recorded activity · ${range.timeZone}`;
  return (
    <>
      <DateTime value={range.startDate} format="datetime" /> –{" "}
      <DateTime value={range.endDate} format="datetime" /> · {range.timeZone}
    </>
  );
}

function CustomerColumns(): DataColumn<CustomerLeaderboardRow>[] {
  return [
    { id: "customer", header: "Customer", required: true, cell: userCell },
    {
      id: "volumeNgn",
      header: "Successful volume",
      description: "Completed transactions converted to their Naira-equivalent amount.",
      sortKey: "volumeNgn",
      align: "right",
      cell: (row) => <Amount value={row.volumeNgn} currency="NGN" />,
    },
    {
      id: "transactionCount",
      header: "Transactions",
      sortKey: "transactionCount",
      align: "right",
      cell: (row) => <span className="tabular-nums">{row.transactionCount.toLocaleString()}</span>,
    },
    {
      id: "totalReferredCount",
      header: "Referred",
      description: "Total non-deleted users this customer has referred on the platform.",
      sortKey: "totalReferredCount",
      align: "right",
      cell: (row) => (
        <span className="tabular-nums">{row.totalReferredCount.toLocaleString()}</span>
      ),
    },
    {
      id: "referralEarnedNgn",
      header: "Total earned",
      description: "Total referral earnings (credited rewards plus pending signup bonuses).",
      sortKey: "referralEarnedNgn",
      align: "right",
      cell: (row) => <Amount value={row.referralEarnedNgn} currency="NGN" />,
    },
    {
      id: "referralCreditedNgn",
      header: "Credited",
      description: "Referral rewards already credited to this customer's wallet.",
      sortKey: "referralCreditedNgn",
      align: "right",
      cell: (row) => <Amount value={row.referralCreditedNgn} currency="NGN" />,
    },
    {
      id: "referralPendingNgn",
      header: "Pending",
      description: "Pending referral signup bonuses waiting to be credited (₦3,000 each).",
      sortKey: "referralPendingNgn",
      align: "right",
      cell: (row) => <Amount value={row.referralPendingNgn} currency="NGN" />,
    },
  ];
}

function CreatorColumns(
  onRemove: ((row: CreatorLeaderboardRow) => void) | undefined,
  isUpdating: boolean,
): DataColumn<CreatorLeaderboardRow>[] {
  const columns: DataColumn<CreatorLeaderboardRow>[] = [
    { id: "creator", header: "Creator", required: true, cell: userCell },
    {
      id: "referralCount",
      header: "Referred (period)",
      sortKey: "referralCount",
      align: "right",
      cell: (row) => <span className="tabular-nums">{row.referralCount.toLocaleString()}</span>,
    },
    {
      id: "totalReferredCount",
      header: "Total referred",
      description: "Total non-deleted users referred on the platform across all time.",
      sortKey: "totalReferredCount",
      align: "right",
      cell: (row) => (
        <span className="tabular-nums">{row.totalReferredCount.toLocaleString()}</span>
      ),
    },
    {
      id: "activeReferredCustomers",
      header: "Active referred",
      description: "Referred customers with at least one successful transaction in this period.",
      sortKey: "activeReferredCustomers",
      align: "right",
      cell: (row) => (
        <span className="tabular-nums">{row.activeReferredCustomers.toLocaleString()}</span>
      ),
    },
    {
      id: "transactionCount",
      header: "Transactions",
      sortKey: "transactionCount",
      align: "right",
      cell: (row) => <span className="tabular-nums">{row.transactionCount.toLocaleString()}</span>,
    },
    {
      id: "volumeNgn",
      header: "Attributed volume",
      sortKey: "volumeNgn",
      align: "right",
      cell: (row) => <Amount value={row.volumeNgn} currency="NGN" />,
    },
    {
      id: "referralEarnedNgn",
      header: "Total earned",
      description: "Total referral earnings (credited rewards plus pending signup bonuses).",
      sortKey: "referralEarnedNgn",
      align: "right",
      cell: (row) => <Amount value={row.referralEarnedNgn} currency="NGN" />,
    },
    {
      id: "referralCreditedNgn",
      header: "Credited",
      description: "Referral rewards already credited to this creator's wallet.",
      sortKey: "referralCreditedNgn",
      align: "right",
      cell: (row) => <Amount value={row.referralCreditedNgn} currency="NGN" />,
    },
    {
      id: "referralPendingNgn",
      header: "Pending",
      description: "Pending referral signup bonuses waiting to be credited (₦3,000 each).",
      sortKey: "referralPendingNgn",
      align: "right",
      cell: (row) => <Amount value={row.referralPendingNgn} currency="NGN" />,
    },
  ];
  if (onRemove) {
    columns.push({
      id: "actions",
      header: "Creator status",
      cell: (row) => (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            onRemove(row);
          }}
          disabled={isUpdating}
          aria-label={`Remove ${displayName(row)} from creators`}
        >
          <UserRoundXIcon aria-hidden />
          Remove
        </Button>
      ),
    });
  }
  return columns;
}

function StaffColumns(): DataColumn<StaffLeaderboardRow>[] {
  return [
    {
      id: "staff",
      header: "Staff member",
      required: true,
      cell: (row) => (
        <span className="grid leading-tight">
          <span className="font-medium">{displayName(row)}</span>
          <span className="text-xs text-muted-foreground">{row.role}</span>
        </span>
      ),
    },
    {
      id: "approvedCount",
      header: "KYC approved",
      sortKey: "approvedCount",
      align: "right",
      cell: (row) => <span className="tabular-nums">{row.approvedCount.toLocaleString()}</span>,
    },
    {
      id: "rejectedCount",
      header: "KYC rejected",
      sortKey: "rejectedCount",
      align: "right",
      cell: (row) => <span className="tabular-nums">{row.rejectedCount.toLocaleString()}</span>,
    },
    {
      id: "supportReplies",
      header: "Support replies",
      description: "Replies sent by staff accounts in in-app support chat; not resolved cases.",
      sortKey: "supportReplies",
      align: "right",
      cell: (row) => <span className="tabular-nums">{row.supportReplies.toLocaleString()}</span>,
    },
    {
      id: "kycDecisions",
      header: "KYC decisions",
      description:
        "Approved plus rejected KYC decisions; a tracked volume measure, not a quality score.",
      sortKey: "kycDecisions",
      align: "right",
      cell: (row) => (
        <span className="tabular-nums">
          {(row.approvedCount + row.rejectedCount).toLocaleString()}
        </span>
      ),
    },
  ];
}

function CustomerPanel({
  period,
  table,
}: {
  period: LeaderboardPeriod;
  table: ReturnType<typeof useLeaderboardTableState>;
}) {
  const sortBy =
    table.sort?.key && CUSTOMER_SORT_KEYS.has(table.sort.key) ? table.sort.key : "volumeNgn";
  const result = useQuery({
    queryKey: [
      "leaderboard",
      "customers",
      period,
      table.page,
      table.pageSize,
      table.search,
      sortBy,
      table.sort?.direction,
    ],
    queryFn: ({ signal }) =>
      fetchCustomerLeaderboard(
        {
          period,
          limit: table.pageSize,
          offset: (table.page - 1) * table.pageSize,
          search: table.search || undefined,
          sortBy,
          sortOrder: table.sort?.direction ?? "desc",
        },
        signal,
      ),
    placeholderData: keepPreviousData,
  });
  const columns = useMemo(() => CustomerColumns(), []);

  return (
    <LeaderboardTable
      title="Customers"
      search={table.search}
      onSearch={table.setSearch}
      searchPlaceholder="Search customers by name or username"
      rows={result.data?.rows ?? []}
      columns={columns}
      total={result.data?.total ?? 0}
      page={table.page}
      pageSize={table.pageSize}
      onPageChange={table.setPage}
      onPageSizeChange={table.setPageSize}
      sort={table.sort}
      onSortChange={table.setSort}
      isLoading={result.isFetching}
      error={result.error}
      onRetry={() => void result.refetch()}
      updatedAt={result.dataUpdatedAt}
      range={result.data?.range}
      emptyDescription="No customers have successful transactions in this period."
    />
  );
}

function CreatorPanel({
  period,
  table,
}: {
  period: LeaderboardPeriod;
  table: ReturnType<typeof useLeaderboardTableState>;
}) {
  const canManageCreators = isSuperAdmin(useAdmin());
  const queryClient = useQueryClient();
  const [candidateSearch, setCandidateSearch] = useState("");
  const sortBy =
    table.sort?.key && CREATOR_SORT_KEYS.has(table.sort.key) ? table.sort.key : "volumeNgn";
  const result = useQuery({
    queryKey: [
      "leaderboard",
      "creators",
      period,
      table.page,
      table.pageSize,
      table.search,
      sortBy,
      table.sort?.direction,
    ],
    queryFn: ({ signal }) =>
      fetchCreatorLeaderboard(
        {
          period,
          limit: table.pageSize,
          offset: (table.page - 1) * table.pageSize,
          search: table.search || undefined,
          sortBy,
          sortOrder: table.sort?.direction ?? "desc",
        },
        signal,
      ),
    placeholderData: keepPreviousData,
  });
  const candidates = useQuery({
    queryKey: ["leaderboard", "creator-candidates", candidateSearch],
    queryFn: ({ signal }) => searchCreatorCandidates(candidateSearch, signal),
    enabled: canManageCreators && candidateSearch.trim().length >= 2,
  });
  const designation = useMutation({
    mutationFn: ({ userId, isCreator }: { userId: string; isCreator: boolean }) =>
      updateCreatorDesignation(userId, isCreator),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
    },
  });
  const columns = useMemo(
    () =>
      CreatorColumns(
        canManageCreators
          ? (row) => {
              designation.mutate({ userId: row.userId, isCreator: false });
            }
          : undefined,
        designation.isPending,
      ),
    [canManageCreators, designation],
  );
  const candidateColumns = useMemo<DataColumn<CreatorCandidate>[]>(
    () => [
      { id: "candidate", header: "Account", required: true, cell: userCell },
      {
        id: "add",
        header: "Action",
        cell: (row) => (
          <Button
            size="sm"
            onClick={() => {
              designation.mutate({ userId: row.userId, isCreator: true });
            }}
            disabled={designation.isPending}
          >
            <UserPlusIcon aria-hidden />
            Add creator
          </Button>
        ),
      },
    ],
    [designation],
  );

  return (
    <div className="grid gap-4">
      {canManageCreators && (
        <section
          className="grid gap-2 rounded-md border bg-card p-3"
          aria-labelledby="creator-add-title"
        >
          <div>
            <h2 id="creator-add-title" className="text-sm font-medium">
              Designate a creator
            </h2>
            <p className="text-xs text-muted-foreground">
              Search by name or username. Creator attribution uses the existing referral
              relationship.
            </p>
          </div>
          <SearchInput
            value={candidateSearch}
            onChange={setCandidateSearch}
            placeholder="Find an account to designate"
          />
          {candidateSearch.trim().length >= 2 && (
            <DataTable
              label="Creator candidates"
              subject="creator candidates"
              rows={candidates.data ?? []}
              columns={candidateColumns}
              getRowId={(row) => row.userId}
              isLoading={candidates.isFetching}
              error={candidates.error}
              onRetry={() => void candidates.refetch()}
              empty={{
                icon: SearchIcon,
                title: "No matching accounts",
                description: "Try a different name or username.",
              }}
            />
          )}
          {designation.isError && (
            <ErrorState error={designation.error} subject="creator designation" />
          )}
          {designation.isSuccess && (
            <p role="status" className="text-sm text-success">
              Creator designation updated.
            </p>
          )}
        </section>
      )}

      <LeaderboardTable
        title="Creators"
        search={table.search}
        onSearch={table.setSearch}
        searchPlaceholder="Search designated creators"
        rows={result.data?.rows ?? []}
        columns={columns}
        total={result.data?.total ?? 0}
        page={table.page}
        pageSize={table.pageSize}
        onPageChange={table.setPage}
        onPageSizeChange={table.setPageSize}
        sort={table.sort}
        onSortChange={table.setSort}
        isLoading={result.isFetching}
        error={result.error}
        onRetry={() => void result.refetch()}
        updatedAt={result.dataUpdatedAt}
        range={result.data?.range}
        emptyDescription="No creators have been designated yet."
      />
    </div>
  );
}

function StaffPanel({
  period,
  table,
}: {
  period: LeaderboardPeriod;
  table: ReturnType<typeof useLeaderboardTableState>;
}) {
  const sortBy =
    table.sort?.key === "approvedCount" ||
    table.sort?.key === "rejectedCount" ||
    table.sort?.key === "supportReplies"
      ? table.sort.key
      : "kycDecisions";
  const result = useQuery({
    queryKey: [
      "leaderboard",
      "staff",
      period,
      table.page,
      table.pageSize,
      table.search,
      sortBy,
      table.sort?.direction,
    ],
    queryFn: ({ signal }) =>
      fetchStaffLeaderboard(
        {
          period,
          limit: table.pageSize,
          offset: (table.page - 1) * table.pageSize,
          search: table.search || undefined,
          sortBy,
          sortOrder: table.sort?.direction ?? "desc",
        },
        signal,
      ),
    placeholderData: keepPreviousData,
  });
  const columns = useMemo(() => StaffColumns(), []);

  return (
    <div className="grid gap-3">
      <div className="rounded-md border border-warning/40 bg-warning/5 p-3 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">Tracked activity only, not a quality score</p>
        <p>
          This view counts recorded KYC decisions and staff chat replies. The system does not
          currently track review accuracy, rework or resolved support cases.
        </p>
      </div>
      <LeaderboardTable
        title="Staff"
        search={table.search}
        onSearch={table.setSearch}
        searchPlaceholder="Search staff by name or username"
        rows={result.data?.rows ?? []}
        columns={columns}
        total={result.data?.total ?? 0}
        page={table.page}
        pageSize={table.pageSize}
        onPageChange={table.setPage}
        onPageSizeChange={table.setPageSize}
        sort={table.sort}
        onSortChange={table.setSort}
        isLoading={result.isFetching}
        error={result.error}
        onRetry={() => void result.refetch()}
        updatedAt={result.dataUpdatedAt}
        range={result.data?.range}
        emptyDescription="No staff activity was recorded in this period."
      />
    </div>
  );
}

function LeaderboardTable<T extends { userId?: string; adminId?: string }>({
  title,
  search,
  onSearch,
  searchPlaceholder,
  rows,
  columns,
  total,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  sort,
  onSortChange,
  isLoading,
  error,
  onRetry,
  updatedAt,
  range,
  emptyDescription,
}: {
  title: string;
  search: string;
  onSearch: (value: string) => void;
  searchPlaceholder: string;
  rows: readonly T[];
  columns: readonly DataColumn<T>[];
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  sort: SortState | null;
  onSortChange: (sort: SortState | null) => void;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  updatedAt: number;
  range?: { startDate: string | null; endDate: string; timeZone: string };
  emptyDescription: string;
}) {
  return (
    <section className="grid gap-2" aria-label={`${title} leaderboard`}>
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={search}
          onChange={onSearch}
          placeholder={searchPlaceholder}
          description="Search matches names and usernames."
        />
        <div className="ml-auto flex items-center gap-2">
          <Freshness updatedAt={updatedAt} isFetching={isLoading} onRefresh={onRetry} />
        </div>
      </div>
      {range && (
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {periodRangeText(range)}
        </p>
      )}
      <DataTable
        label={`${title} leaderboard`}
        subject={`${title.toLowerCase()} leaderboard`}
        rows={rows}
        columns={columns}
        getRowId={(row) => row.userId ?? row.adminId ?? ""}
        isLoading={isLoading}
        error={error}
        onRetry={onRetry}
        empty={{
          icon: TrophyIcon,
          title: `No ${title.toLowerCase()} to rank`,
          description: emptyDescription,
        }}
        sort={sort}
        onSortChange={onSortChange}
      />
      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />
    </section>
  );
}

function OverviewSection<T>({
  title,
  rows,
  getId,
  name,
  details,
}: {
  title: string;
  rows: readonly T[];
  getId: (row: T) => string;
  name: (row: T) => string;
  details: (row: T) => ReactNode;
}) {
  return (
    <section className="grid content-start gap-2 rounded-md border bg-card p-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      {rows.length ? (
        <ol className="grid gap-2">
          {rows.map((row, index) => (
            <li
              key={getId(row)}
              className="flex items-center justify-between gap-3 border-b pb-2 last:border-0 last:pb-0"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="w-5 shrink-0 text-xs text-muted-foreground tabular-nums">
                  {index + 1}
                </span>
                <span className="truncate">{name(row)}</span>
              </span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {details(row)}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">No activity for this period.</p>
      )}
    </section>
  );
}

function AllOverview({ period }: { period: LeaderboardPeriod }) {
  const result = useQuery({
    queryKey: ["leaderboard", "overview", period],
    queryFn: ({ signal }) => fetchLeaderboardOverview(period, signal),
    placeholderData: keepPreviousData,
  });
  const overview = result.data;
  const range = overview?.customers.range;

  if (result.error && !overview) {
    return (
      <ErrorState
        error={result.error}
        subject="leaderboard overview"
        onRetry={() => void result.refetch()}
      />
    );
  }

  return (
    <div className="grid gap-3">
      {range && (
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {periodRangeText(range)}
        </p>
      )}
      <div className="grid gap-3 xl:grid-cols-3">
        <OverviewSection
          title="Top customers · volume & referrals"
          rows={overview?.customers.rows ?? []}
          getId={(row) => row.userId}
          name={displayName}
          details={(row) => (
            <>
              <Amount value={row.volumeNgn} currency="NGN" /> · {row.totalReferredCount} ref ·{" "}
              <Amount value={row.referralEarnedNgn} currency="NGN" /> earned
            </>
          )}
        />
        <OverviewSection
          title="Top creators · volume & referrals"
          rows={overview?.creators.rows ?? []}
          getId={(row) => row.userId}
          name={displayName}
          details={(row) => (
            <>
              <Amount value={row.volumeNgn} currency="NGN" /> · {row.totalReferredCount} ref ·{" "}
              <Amount value={row.referralEarnedNgn} currency="NGN" /> earned
            </>
          )}
        />
        <OverviewSection
          title="Staff · tracked activity"
          rows={overview?.staff.rows ?? []}
          getId={(row) => row.adminId}
          name={displayName}
          details={(row) =>
            `${row.approvedCount + row.rejectedCount} KYC decisions · ${row.supportReplies} replies`
          }
        />
      </div>
      <p className="text-xs text-muted-foreground">
        These are separate rankings for different populations. Staff figures show activity volume,
        not review quality or overall performance.
      </p>
      <div className="flex items-center justify-end">
        <Freshness
          updatedAt={result.dataUpdatedAt}
          isFetching={result.isFetching}
          onRefresh={() => void result.refetch()}
        />
      </div>
    </div>
  );
}

export function LeaderboardView() {
  const [state, setState] = useQueryStates(
    {
      tab: parseAsStringLiteral(TABS).withDefault("all"),
      period: parseAsStringLiteral(LEADERBOARD_PERIODS).withDefault("monthly"),
    },
    { clearOnDefault: true },
  );
  const table = useLeaderboardTableState({ key: "volumeNgn", direction: "desc" });

  function changeTab(value: string) {
    if (!isLeaderboardTab(value)) return;
    void setState({ tab: value });
    table.setPage(1);
  }

  function changePeriod(value: LeaderboardPeriod) {
    void setState({ period: value });
    table.setPage(1);
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Select
          value={state.period}
          onValueChange={(value) => {
            if (isLeaderboardPeriod(value)) changePeriod(value);
          }}
        >
          <SelectTrigger aria-label="Period" className="h-8 w-auto min-w-36 gap-1.5 text-sm">
            <span className="text-muted-foreground">Period:</span>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PERIOD_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground">
          Calendar periods use West Africa Time. Default ranking is by successful Naira-equivalent
          volume.
        </span>
      </div>
      <Tabs value={state.tab} onValueChange={changeTab}>
        <TabsList aria-label="Leaderboard categories">
          {TABS.map((tab) => (
            <TabsTrigger key={tab} value={tab}>
              {tab === "all" ? (
                <MedalIcon aria-hidden />
              ) : tab === "customers" ? (
                <CircleUserRoundIcon aria-hidden />
              ) : tab === "creators" ? (
                <BadgeCheckIcon aria-hidden />
              ) : (
                <TrophyIcon aria-hidden />
              )}
              {TAB_LABELS[tab]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="all">
          <AllOverview period={state.period} />
        </TabsContent>
        <TabsContent value="customers">
          <CustomerPanel period={state.period} table={table} />
        </TabsContent>
        <TabsContent value="creators">
          <CreatorPanel period={state.period} table={table} />
        </TabsContent>
        <TabsContent value="staff">
          <StaffPanel period={state.period} table={table} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
