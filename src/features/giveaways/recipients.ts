import type { GiveawayRecipient } from "./api";

export type Entry = { email?: string; username?: string };

export function entry(value: string): Entry {
  const text = value.trim().toLowerCase();
  return text.includes("@") && !text.startsWith("@")
    ? { email: text }
    : { username: text.replace(/^@/, "") };
}

export function parseCsv(text: string): Entry[] {
  // Only single-line identity fields are accepted. Reject malformed quotes.
  const rows = text
    .replace(/^\uFEFF/, "")
    .split(/\r\n?|\n/)
    .filter((line) => line.trim())
    .map((line) => {
      const fields: string[] = [];
      const field = /\s*(?:"((?:[^"]|"")*)"|([^",]*))\s*,/y;
      const input = line + ",";
      while (field.lastIndex < input.length) {
        const match = field.exec(input);
        if (!match) throw new Error("Check the quotation marks in your CSV.");
        fields.push((match[1] ?? match[2] ?? "").replaceAll('""', '"').trim().toLowerCase());
      }
      return fields;
    });
  const header = rows[0]?.map((value) => value.replace(/[ _-]/g, "")) ?? [];
  const email = header.indexOf("email");
  const username = header.indexOf("username");
  const named = email >= 0 || username >= 0;
  if (named) {
    if (header.some((key, i) => ["email", "username"].includes(key) && header.indexOf(key) !== i))
      throw new Error("Use only one email column and one username column.");
    rows.shift();
  }
  if (!rows.length) throw new Error("The CSV has no recipients.");
  return rows.map((row, i) => {
    const invalid = new Error(
      `Check CSV row ${i + (named ? 2 : 1)}. Supply an email, username or both.`,
    );
    if (named && row.length > header.length) throw invalid;
    const values = named ? [row[email], row[username]] : row.filter(Boolean);
    if (!named && (values.length > 2 || !values.length)) throw invalid;
    const result: Entry = {};
    for (const [index, value] of values.entries()) {
      if (!value) continue;
      const item = named
        ? index === 0
          ? { email: value }
          : { username: value.replace(/^@/, "") }
        : entry(value);
      if ((item.email && result.email) || (item.username && result.username)) throw invalid;
      Object.assign(result, item);
    }
    if (!result.email && !result.username) throw invalid;
    return result;
  });
}

export function entryKey(row: Entry): string {
  return `${row.username ?? ""}|${row.email ?? ""}`;
}

export function dedupeEntries(rows: Entry[]): { unique: Entry[]; removedCount: number } {
  const seen = new Set<string>();
  const unique: Entry[] = [];
  let removedCount = 0;
  for (const row of rows) {
    const key = entryKey(row);
    if (seen.has(key)) {
      removedCount++;
      continue;
    }
    seen.add(key);
    unique.push(row);
  }
  return { unique, removedCount };
}

export function verifyEntries(
  rows: Entry[],
  users: GiveawayRecipient[],
  selected: Map<string, GiveawayRecipient>,
) {
  const additions = new Map<string, GiveawayRecipient>();
  const issues: string[] = [];
  const duplicateEntries: string[] = [];
  const issueIndices = new Set<number>();
  const duplicateIndices = new Set<number>();
  let duplicates = 0;
  for (const [index, row] of rows.entries()) {
    const matches = users.filter(
      (user) =>
        (row.email === undefined || user.email.toLowerCase() === row.email) &&
        (row.username === undefined || user.userName?.toLowerCase() === row.username),
    );
    const user = matches[0];
    if (!user || matches.length !== 1) {
      issues.push(Object.values(row).join(" / "));
      issueIndices.add(index);
    } else if (selected.has(user.userId) || additions.has(user.userId)) {
      duplicates++;
      duplicateIndices.add(index);
      duplicateEntries.push(
        [row.username && `@${row.username}`, row.email].filter(Boolean).join(" / "),
      );
    } else additions.set(user.userId, user);
  }
  return { additions, issues, duplicates, duplicateEntries, issueIndices, duplicateIndices };
}
