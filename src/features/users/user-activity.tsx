"use client";

import { useQuery } from "@tanstack/react-query";
import { ActivityIcon, ChevronRightIcon, SearchIcon } from "lucide-react";
import { useState } from "react";

import { Pagination } from "@/components/data-table/pagination";
import { DateTime } from "@/components/format/date-time";
import { EmptyState } from "@/components/states/empty-state";
import { ErrorState } from "@/components/states/error-state";
import { Freshness } from "@/components/states/freshness";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { humanizeEnum } from "@/lib/format";

import { fetchUserActivity } from "./api";

// Legacy metadata may contain private payloads. Only display known diagnostic fields.
const visibleFields = new Set([
  "outcome",
  "steps",
  "providerMatch",
  "missingNinFields",
  "missingBvnFields",
  "providerFailedChecks",
  "stage",
  "errorCode",
  "failedChecks",
  "comparison",
  "provider",
  "fallbackFrom",
  "nameSource",
  "confidence",
  "nameScore",
  "dobScore",
  "phoneScore",
  "genderScore",
  "addressScore",
  "method",
  "endpoint",
  "httpStatus",
  "durationMs",
  "requestId",
  "amount",
  "coin",
  "currency",
  "reference",
  "transactionId",
  "attempts",
  "os",
  "status",
  "reason",
  "type",
  "network",
  "fee",
  "asset",
  "timestamp",
]);

const fieldLabels: Record<string, string> = {
  httpStatus: "HTTP status",
  durationMs: "Duration (ms)",
  requestId: "Request ID",
  dobScore: "Date of birth score",
  missingNinFields: "Missing or invalid NIN fields",
  missingBvnFields: "Missing or invalid BVN fields",
  providerFailedChecks: "Provider checks that failed",
  providerMatch: "Provider match flag",
  comparison: "BVN and NIN comparison",
  outcome: "Request outcome",
  confidence: "Confidence (%)",
};
const SECURITY_ACTIONS =
  /LOGIN_FAILED|NEW_DEVICE|LOCKED|PIN_FAILED|SESSION_REVOKED|TWO_FA_DISABLED|PASSWORD/;

const BIOMETRIC_DENIAL_LABELS = new Map([
  ["BIOMETRIC_DEVICE_BLOCKED", "Biometric enrollment blocked"],
  ["DEVICE_REVOKED", "Biometric sign-in denied on a revoked device"],
  ["DEVICE_VERIFICATION_REQUIRED", "Biometric sign-in requires device verification"],
]);

/** The customer's own activity log: sign-ins, security changes, KYC and money movement. */
export function UserActivity({ userId }: { userId: string }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [search, setSearch] = useState("");
  const result = useQuery({
    queryKey: ["user-activity", userId, page, pageSize, search],
    queryFn: ({ signal }) =>
      fetchUserActivity(userId, { limit: pageSize, offset: (page - 1) * pageSize, search }, signal),
    placeholderData: (previous, query) => (query?.queryKey[1] === userId ? previous : undefined),
  });

  if (result.isPending) return <Skeleton className="h-64" />;
  if (result.isError)
    return (
      <ErrorState error={result.error} subject="activity" onRetry={() => void result.refetch()} />
    );
  if (result.data.total === 0 && !search) {
    return (
      <EmptyState
        icon={ActivityIcon}
        title="No recorded activity"
        description="Sign-ins, security changes and transactions are logged here as the customer uses the app."
      />
    );
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-xs">
          <SearchIcon className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search actions, outcomes, IDs…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="h-8 pl-8 text-xs"
          />
        </div>
        <Freshness
          updatedAt={result.dataUpdatedAt}
          isFetching={result.isFetching}
          onRefresh={() => void result.refetch()}
        />
      </div>
      <ol className="divide-y rounded-md border bg-card" aria-label="Customer activity">
        {result.data.logs.map((log) => (
          <li key={log.id}>
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md hover:bg-muted/50 focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
                <ChevronRightIcon className="ml-3 size-4 shrink-0 text-muted-foreground group-open:rotate-90" />
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm">
                  <DateTime value={log.createdAt} className="w-40 text-muted-foreground" />
                  <Badge tone={SECURITY_ACTIONS.test(log.action) ? "warning" : "neutral"}>
                    {log.metadata?.method === "biometrics"
                      ? BIOMETRIC_DENIAL_LABELS.get(String(log.metadata.reason)) ||
                        humanizeEnum(log.action)
                      : humanizeEnum(log.action)}
                  </Badge>
                  {typeof log.metadata?.outcome === "string" && (
                    <Badge
                      tone={
                        log.metadata.outcome === "Succeeded"
                          ? "success"
                          : log.metadata.outcome === "Failed"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {log.metadata.outcome}
                    </Badge>
                  )}
                  {typeof log.metadata?.failedChecks === "string" && (
                    <span className="text-xs text-destructive">{log.metadata.failedChecks}</span>
                  )}
                  {log.ipAddress && (
                    <span className="font-mono text-xs text-muted-foreground">{log.ipAddress}</span>
                  )}
                  {log.location && log.location !== "Unknown" && (
                    <span className="text-xs text-muted-foreground">{log.location}</span>
                  )}
                  {log.deviceInfo && (
                    <span className="truncate text-xs text-muted-foreground">{log.deviceInfo}</span>
                  )}
                </div>
              </summary>
              <dl className="grid gap-x-6 gap-y-3 border-t bg-muted/30 px-5 py-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                {Object.entries({
                  "Activity ID": log.id,
                  "Recorded at (UTC)": log.createdAt,
                  "IP address": log.ipAddress,
                  Device: log.deviceInfo,
                  Location: log.location,
                  ...Object.fromEntries(
                    Object.entries(log.metadata ?? {})
                      .filter(
                        ([key, value]) =>
                          visibleFields.has(key) &&
                          ["string", "number", "boolean"].includes(typeof value),
                      )
                      .map(([key, value]) => [
                        fieldLabels[key] ??
                          key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()),
                        String(value),
                      ]),
                  ),
                }).map(
                  ([label, value]) =>
                    value != null && (
                      <div key={label} className={label === "Steps" ? "col-span-full" : "min-w-0"}>
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd className="mt-1 font-medium break-words">{value}</dd>
                      </div>
                    ),
                )}
                {(
                  [
                    ["requestSnapshot", "Sanitized request payload"],
                    ["responseSnapshot", "Sanitized response body"],
                  ] as const
                ).map(([field, label]) => {
                  const snapshot = log.metadata?.[field];
                  if (snapshot === undefined) return null;
                  return (
                    <div key={field} className="col-span-full min-w-0">
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="mt-1">
                        <pre className="max-h-80 overflow-auto rounded-md bg-muted p-3 font-mono text-xs break-words whitespace-pre-wrap">
                          {JSON.stringify(snapshot, null, 2)}
                        </pre>
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </details>
          </li>
        ))}
      </ol>
      <Pagination
        page={page}
        pageSize={pageSize}
        total={result.data.total}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />
    </div>
  );
}
