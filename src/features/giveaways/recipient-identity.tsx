import type { GiveawayRecipient } from "./api";

export function RecipientIdentity({ user }: { user: GiveawayRecipient }) {
  const name = [user.firstName, user.lastName].join(" ").trim();
  const initials = [user.firstName, user.lastName].map((part) => part.trim().charAt(0)).join("");
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3 text-left text-sm">
      <span
        aria-hidden
        className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary uppercase"
      >
        {initials || user.email.charAt(0)}
      </span>
      <span className="grid min-w-0 gap-0.5">
        <span className="flex flex-wrap items-baseline gap-x-2 break-words">
          <span className="font-medium">{name || "Unnamed customer"}</span>
          {user.userName && (
            <span className="text-xs break-all text-muted-foreground">@{user.userName}</span>
          )}
        </span>
        <span className="text-xs break-all text-muted-foreground">{user.email}</span>
      </span>
    </span>
  );
}
