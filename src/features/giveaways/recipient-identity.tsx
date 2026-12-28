import type { GiveawayRecipient } from "./api";

export function RecipientIdentity({ user }: { user: GiveawayRecipient }) {
  const name = [user.firstName, user.lastName].join(" ").trim();
  const initials = [user.firstName, user.lastName].map((part) => part.trim().charAt(0)).join("");
  const kycLevel =
    typeof user.level === "number" && Number.isFinite(user.level) ? user.level : null;
  const kycBadgeClass =
    kycLevel !== null && kycLevel >= 1
      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
      : "bg-amber-500/10 text-amber-700 dark:text-amber-400";
  const details = [user.email, user.phoneNumber].filter(Boolean).join(" · ");

  return (
    <span className="flex min-w-0 flex-1 items-center gap-3 text-left text-sm">
      <span
        aria-hidden
        className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary uppercase"
      >
        {initials || user.email.charAt(0)}
      </span>
      <span className="grid min-w-0 gap-0.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 break-words">
          <span className="font-medium">{name || "Unnamed customer"}</span>
          {user.userName && (
            <span className="text-xs break-all text-muted-foreground">@{user.userName}</span>
          )}
          {kycLevel !== null && (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${kycBadgeClass}`}
            >
              KYC {kycLevel}
            </span>
          )}
          {user.isConfirmed === false && (
            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-muted-foreground">
              Unconfirmed
            </span>
          )}
        </span>
        <span className="text-xs break-all text-muted-foreground">{details}</span>
      </span>
    </span>
  );
}
