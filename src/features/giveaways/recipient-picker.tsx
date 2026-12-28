import { useQuery } from "@tanstack/react-query";
import { UploadIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { type GiveawayRecipient, searchGiveawayRecipients } from "./api";
import { type Entry, entry, parseCsv, verifyEntries } from "./recipients";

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
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [rows, setRows] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const query = search.trim().replace(/^@/, "");
  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(query);
    }, 350);
    return () => {
      clearTimeout(timer);
    };
  }, [query]);
  const live = useQuery({
    queryKey: ["giveaway-recipients", term],
    queryFn: ({ signal }) => searchGiveawayRecipients(term, signal),
    enabled: term === query && term.length >= 2,
    gcTime: 0,
  });
  const identifiers = [...new Set(rows.flatMap((row) => Object.values(row)))];
  const batch = useQuery({
    queryKey: ["giveaway-verify", identifiers],
    queryFn: ({ signal }) => searchGiveawayRecipients(identifiers, signal),
    enabled: identifiers.length > 0 && !reading,
    gcTime: 0,
  });
  const { additions, issues, duplicates } = verifyEntries(rows, batch.data ?? [], selected);
  const full = selected.size + additions.size > 100;
  function update(next: string, items: Entry[] = [], replace = false) {
    const combined = replace ? items : [...rows, ...items];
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
  return (
    <fieldset disabled={busy} className="grid min-w-0 gap-3">
      <Label htmlFor="giveaway-search">Find customers</Label>
      <div className="flex flex-wrap gap-2">
        <Input
          id="giveaway-search"
          className="min-w-48 flex-1"
          value={search}
          placeholder="Search by name, email or @username"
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
            if (e.key === "Enter") {
              e.preventDefault();
              split(search, true);
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          disabled={!search.trim()}
          onClick={() => {
            split(search, true);
          }}
        >
          Verify
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Choose a suggestion or separate exact emails and usernames with commas. Press Enter to
        verify the last entry.
      </p>
      {query.length >= 2 && (
        <div aria-live="polite" className="max-h-60 overflow-auto rounded-md border p-2 text-sm">
          {term !== query || live.isFetching
            ? "Searching…"
            : live.isError
              ? "Search failed. Try again."
              : live.data?.length
                ? live.data.map((user) => (
                    <button
                      type="button"
                      key={user.userId}
                      disabled={selected.has(user.userId) || selected.size >= 100}
                      className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md p-2 text-left hover:bg-muted disabled:opacity-60"
                      onClick={() => {
                        onSelect(new Map(selected).set(user.userId, user));
                        update("");
                      }}
                    >
                      <span>
                        {user.firstName} {user.lastName} {user.userName && `@${user.userName}`} ·{" "}
                        {user.email}
                      </span>
                      <span>{selected.has(user.userId) ? "Selected" : "Add"}</span>
                    </button>
                  ))
                : "No eligible customers found."}
        </div>
      )}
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
              {issues.length > 0 && (
                <p role="alert" className="max-h-32 overflow-auto break-words text-destructive">
                  No unique eligible match for {issues.join(", ")}. These entries will be excluded.
                </p>
              )}
              {full && <p role="alert">Remove customers to stay within 100 per campaign.</p>}
              <ul className="max-h-44 overflow-auto">
                {[...additions.values()].map((user) => (
                  <li key={user.userId}>
                    {user.firstName} {user.lastName} {user.userName && `@${user.userName}`} ·{" "}
                    {user.email}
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
