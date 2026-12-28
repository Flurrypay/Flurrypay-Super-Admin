import { useQuery } from "@tanstack/react-query";
import { CheckIcon, PlusIcon, SearchIcon, UploadIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

import { type GiveawayRecipient, lookupGiveawayRecipients, searchGiveawayRecipients } from "./api";
import { RecipientIdentity } from "./recipient-identity";
import { dedupeEntries, type Entry, entry, parseCsv, verifyEntries } from "./recipients";

export function RecipientPicker({
  selected,
  onSelect,
  disabled,
  onPending,
}: {
  selected: Map<string, GiveawayRecipient>;
  onSelect: (next: Map<string, GiveawayRecipient>) => void;
  disabled: boolean;
  onPending: (pending: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState(-1);
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [rows, setRows] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const query = search.trim().replace(/^@+/, "");
  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(query);
    }, 300);
    return () => {
      clearTimeout(timer);
    };
  }, [query]);
  const live = useQuery({
    queryKey: ["giveaway-recipients", term],
    queryFn: ({ signal }) => lookupGiveawayRecipients(term, signal),
    enabled: term === query && term.length >= 2,
    placeholderData: (previousData) => (query.length >= 2 ? previousData : undefined),
    gcTime: 0,
  });
  const identifiers = [...new Set(rows.flatMap((row) => Object.values(row)))];
  const batch = useQuery({
    queryKey: ["giveaway-verify", identifiers],
    queryFn: ({ signal }) => searchGiveawayRecipients(identifiers, signal),
    enabled: identifiers.length > 0 && !reading,
    gcTime: 0,
  });
  const { additions, issues, duplicates, duplicateEntries, issueIndices, duplicateIndices } =
    verifyEntries(rows, batch.data ?? [], selected);
  const full = selected.size + additions.size > 100;
  const hasBatchResults = !reading && !batch.isFetching && !batch.isError && rows.length > 0;
  const orderedChips = rows
    .map((row, index) => ({
      row,
      index,
      isIssue: hasBatchResults && issueIndices.has(index),
      isDuplicate: hasBatchResults && duplicateIndices.has(index),
    }))
    .sort((a, b) => {
      const rank = (item: typeof a) => (item.isIssue ? 0 : item.isDuplicate ? 1 : 2);
      return rank(a) - rank(b) || a.index - b.index;
    });
  function update(next: string, items: Entry[] = [], replace = false) {
    setActive(-1);
    const { unique: combined } = dedupeEntries(replace ? items : [...rows, ...items]);
    onPending(Boolean(next.trim() || combined.length));
    if (
      combined.length > 100 ||
      combined.some((row) =>
        Object.values(row).some((value) => !value || value.length > 254 || /\s/.test(value)),
      )
    ) {
      setError("Add up to 100 entries at a time. Check for spaces or invalid identifiers.");
      return;
    }
    setError("");
    setRows(combined);
    setSearch(next);
  }
  function split(value: string, complete = false) {
    const parts = value.split(/[,\r\n]/);
    const next = complete ? "" : (parts.pop() ?? "");
    update(next, parts.filter((part) => part.trim()).map(entry));
  }
  async function upload(files: FileList | null) {
    if (disabled || reading || !files?.length) return;
    const file = files[0];
    if (!file) return;
    onPending(true);
    setReading(true);
    try {
      if (
        files.length !== 1 ||
        !file.name.toLowerCase().endsWith(".csv") ||
        file.size > 1024 * 1024
      )
        throw new Error("Choose one CSV file up to 1 MB.");
      update(search, parseCsv(await file.text()));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the CSV.");
    } finally {
      setReading(false);
    }
  }
  const busy = disabled || reading;
  const results = query.length >= 2 && !live.isError ? (live.data?.data ?? []) : [];
  const ineligible = query.length >= 2 && !live.isError ? (live.data?.ineligible ?? []) : [];
  const searching = term !== query || live.isFetching;
  function choose(user: GiveawayRecipient) {
    if (selected.has(user.userId) || selected.size >= 100) return;
    onSelect(new Map(selected).set(user.userId, user));
    update("");
    inputRef.current?.focus();
  }
  return (
    <fieldset disabled={busy} className="grid min-w-0 gap-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="giveaway-search">Find customers</Label>
        <span className="text-xs text-muted-foreground tabular-nums">
          {selected.size} of 100 selected
        </span>
      </div>
      <div className="rounded-lg border bg-background focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
        {rows.length > 0 && (
          <div className="flex max-h-36 flex-wrap gap-1.5 overflow-auto px-3 pt-3">
            {orderedChips.map(({ row, index: i, isIssue, isDuplicate }) => {
              const label = [row.username && "@" + row.username, row.email]
                .filter(Boolean)
                .join(" · ");
              const chipClass = isIssue
                ? "border border-destructive bg-destructive/10 text-destructive hover:bg-destructive/20"
                : isDuplicate
                  ? "border border-amber-500/50 bg-amber-500/10 text-amber-800 hover:bg-amber-500/20 dark:text-amber-300"
                  : "border border-transparent bg-muted hover:bg-destructive/10";
              return (
                <button
                  key={`${i}-${label}`}
                  type="button"
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs transition-colors ${chipClass}`}
                  aria-label={`Discard ${label}`}
                  onClick={() => {
                    update(
                      search,
                      rows.filter((_, index) => index !== i),
                      true,
                    );
                  }}
                >
                  <span className="break-all">{label}</span>
                  <XIcon aria-hidden className="size-3 shrink-0" />
                </button>
              );
            })}
          </div>
        )}
        <div className="flex items-center gap-2 p-2 pl-3">
          <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            id="giveaway-search"
            className="min-w-0 flex-1 bg-transparent py-1.5 text-sm outline-none placeholder:text-muted-foreground"
            value={search}
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="none"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={results.length > 0}
            aria-controls={results.length ? "giveaway-options" : undefined}
            aria-activedescendant={results[active] ? `giveaway-option-${active}` : undefined}
            placeholder={rows.length ? "Add another customer…" : "Name, email or @username"}
            maxLength={254}
            onChange={(e) => {
              split(e.target.value);
            }}
            onPaste={(e) => {
              const text = e.clipboardData.getData("text");
              if (!/[,\r\n]/.test(text)) return;
              e.preventDefault();
              const input = e.currentTarget;
              split(
                search.slice(0, input.selectionStart ?? 0) +
                  text +
                  search.slice(input.selectionEnd ?? search.length),
                true,
              );
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Escape") {
                update("");
                return;
              }
              if (results.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
                e.preventDefault();
                const index =
                  e.key === "ArrowDown"
                    ? (active + 1) % results.length
                    : active <= 0
                      ? results.length - 1
                      : active - 1;
                setActive(index);
                document
                  .getElementById(`giveaway-option-${index}`)
                  ?.scrollIntoView({ block: "nearest" });
              }
              if (e.key === "Enter") {
                e.preventDefault();
                const user = results[active];
                if (user) choose(user);
                else split(search, true);
              }
            }}
          />
          {search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                update("");
                inputRef.current?.focus();
              }}
            >
              <XIcon className="size-4 text-muted-foreground" />
            </button>
          )}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={!search.trim()}
            onClick={() => {
              split(search, true);
              inputRef.current?.focus();
            }}
          >
            Verify
          </Button>
        </div>
        {query.length >= 2 && (
          <div className="border-t text-sm">
            {results.length ? (
              <>
                <div
                  id="giveaway-options"
                  role="listbox"
                  aria-label="Eligible customers"
                  className="max-h-64 divide-y overflow-auto"
                >
                  {results.map((user, i) => {
                    const added = selected.has(user.userId);
                    const exact = [user.email, user.userName].some(
                      (value) => value?.toLowerCase() === query.toLowerCase(),
                    );
                    return (
                      <button
                        id={`giveaway-option-${i}`}
                        type="button"
                        role="option"
                        aria-selected={added}
                        tabIndex={-1}
                        key={user.userId}
                        disabled={added || selected.size >= 100}
                        className={`flex w-full items-center gap-2 px-3 py-2 hover:bg-muted disabled:opacity-60 ${active === i ? "bg-muted" : ""}`}
                        onClick={() => {
                          choose(user);
                        }}
                      >
                        <RecipientIdentity user={user} />
                        {exact && (
                          <span className="hidden rounded-full bg-primary/10 px-2 py-1 text-xs text-primary sm:inline">
                            Exact match
                          </span>
                        )}
                        <span className="flex items-center gap-1 text-xs font-medium text-primary">
                          {added ? (
                            <CheckIcon className="size-4" />
                          ) : (
                            <PlusIcon className="size-4" />
                          )}
                          {added ? "Selected" : "Add"}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {(searching || results.length >= 50) && (
                  <p role="status" className="border-t px-3 py-1.5 text-xs text-muted-foreground">
                    {searching
                      ? "Updating matches…"
                      : "Showing the top 50 matches. Keep typing to narrow down."}
                  </p>
                )}
              </>
            ) : (
              <div role="status" className="grid gap-2 p-3 text-muted-foreground">
                <p>
                  {searching
                    ? "Searching…"
                    : live.isError
                      ? "Search failed. Try again."
                      : "No eligible customers found."}
                </p>
                {!searching && !live.isError && ineligible.length > 0 && (
                  <ul className="grid gap-1.5 border-t pt-2 text-xs">
                    <li className="font-medium text-foreground">
                      Matching account(s) exist, but are not eligible for a giveaway:
                    </li>
                    {ineligible.map((user) => (
                      <li
                        key={user.userId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded bg-muted/50 px-2.5 py-1.5"
                      >
                        <RecipientIdentity user={user} />
                        <span className="font-medium text-destructive">
                          {user.reasons.join(" · ") || "Ineligible"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Choose a match or paste emails and usernames separated by commas. Enter verifies an email or
        username.
      </p>
      <label
        className="flex cursor-pointer flex-wrap items-center gap-3 rounded-lg border border-dashed bg-muted/20 p-4 text-sm focus-within:ring-2 focus-within:ring-ring hover:bg-muted"
        onDragOver={(e) => {
          e.preventDefault();
        }}
        onDrop={(e) => {
          e.preventDefault();
          void upload(e.dataTransfer.files);
        }}
      >
        <UploadIcon className="size-5" aria-hidden />
        <span className="font-medium">Drop a CSV here or browse files</span>
        <span className="text-muted-foreground">
          Use email, username or both columns. Up to 100 rows.
        </span>
        <input
          type="file"
          className="sr-only"
          accept=".csv,text/csv"
          onChange={(e) => {
            void upload(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      {(rows.length > 0 || error || reading) && (
        <div aria-live="polite" className="grid gap-2 rounded-md border p-3 text-sm">
          {error ? (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          ) : reading || batch.isFetching ? (
            "Verifying customers…"
          ) : batch.isError ? (
            <Button type="button" variant="outline" onClick={() => void batch.refetch()}>
              Verification failed. Retry
            </Button>
          ) : (
            <>
              <strong>
                {additions.size} verified · {duplicates} duplicates · {issues.length} unresolved
              </strong>
              {(issues.length > 0 || duplicates > 0) && (
                <div className="flex flex-wrap gap-2">
                  {issues.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="border-destructive/50 text-destructive hover:bg-destructive/10"
                      onClick={() => {
                        update(
                          search,
                          rows.filter((_, index) => !issueIndices.has(index)),
                          true,
                        );
                      }}
                    >
                      Remove missing ({issues.length})
                    </Button>
                  )}
                  {duplicates > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        update(
                          search,
                          rows.filter((_, index) => !duplicateIndices.has(index)),
                          true,
                        );
                      }}
                    >
                      Trim duplicates ({duplicates})
                    </Button>
                  )}
                </div>
              )}
              {duplicateEntries.length > 0 && (
                <p className="max-h-24 overflow-auto text-xs break-words text-muted-foreground">
                  Duplicate entries skipped: {duplicateEntries.join(", ")}.
                </p>
              )}
              {issues.length > 0 && (
                <p role="alert" className="max-h-32 overflow-auto break-words text-destructive">
                  No unique eligible match for {issues.join(", ")}. These entries will be excluded.
                </p>
              )}
              {full && <p role="alert">Remove customers to stay within 100 per campaign.</p>}
              <ul className="max-h-44 overflow-auto">
                {[...additions.values()].map((user) => (
                  <li key={user.userId} className="py-2">
                    <RecipientIdentity user={user} />
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                disabled={full || !additions.size}
                onClick={() => {
                  onSelect(new Map([...selected, ...additions]));
                  update(search, [], true);
                }}
              >
                Add {additions.size} verified customers
                {issues.length ? " and skip unresolved entries" : ""}
              </Button>
            </>
          )}
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              update("", [], true);
            }}
          >
            Discard pending entries
          </Button>
        </div>
      )}
    </fieldset>
  );
}
