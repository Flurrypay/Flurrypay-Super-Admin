"use client";

import {
  CheckIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  ExternalLinkIcon,
  InfoIcon,
  TriangleAlertIcon,
} from "lucide-react";
import type { Route } from "next";

import { DateTime } from "@/components/format/date-time";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

import { type AdminNotification, notificationTarget } from "./api";

const TYPE_ICON = {
  success: { icon: CircleCheckIcon, className: "text-success" },
  info: { icon: InfoIcon, className: "text-info" },
  warning: { icon: TriangleAlertIcon, className: "text-warning" },
  error: { icon: CircleAlertIcon, className: "text-destructive" },
} as const;

/** What a notification points at, in words, for the "open" affordance. */
const TARGET_LABEL: Record<string, string> = {
  user: "Open customer",
  transaction: "Open transaction",
  case: "Open case",
  alert: "Open alert",
  kyc: "Open KYC review",
  supportMessage: "Open message",
  chatRoom: "Open conversation",
  stranded: "Open stranded transfers",
  treasury: "Open treasury",
};

interface Props {
  notification: AdminNotification;
  /** Called with the resolved console route, or null when it points nowhere. */
  onActivate: (notification: AdminNotification, href: Route | null) => void;
  /** Optional inline action to mark single notification as read */
  onMarkRead?: (id: string) => void;
  /** The full-page list shows the whole body; the bell clamps it. */
  expanded?: boolean;
}

/**
 * One notification, as a clickable row.
 *
 * Activating it opens the full notification details dialog (and marks it read if unread).
 * If unread, an inline checkmark button allows marking it read directly in one click.
 */
export function NotificationRow({
  notification,
  onActivate,
  onMarkRead,
  expanded = false,
}: Props) {
  const { icon: Icon, className } = TYPE_ICON[notification.type];
  const href = notificationTarget(notification);
  const targetLabel = notification.entityType
    ? (TARGET_LABEL[notification.entityType] ?? "Open")
    : "Open";

  return (
    <div
      role="button"
      tabIndex={0}
      className={cn(
        "group flex w-full min-w-0 max-w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-muted/60 cursor-pointer overflow-hidden",
        !notification.read && "bg-accent/30",
      )}
      aria-label={`${notification.title}. View details.`}
      onClick={() => {
        onActivate(notification, href);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onActivate(notification, href);
        }
      }}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", className)} aria-hidden />
      <span className="grid min-w-0 flex-1 gap-0.5 overflow-hidden">
        <span className="flex items-center gap-2 text-sm font-medium">
          <span
            className={cn(
              "min-w-0 break-words [word-break:break-word]",
              expanded ? "" : "truncate",
            )}
          >
            {notification.title}
          </span>
          {notification.priority === "high" && <Badge tone="danger">High</Badge>}
          {!notification.read && (
            <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-label="Unread" />
          )}
        </span>
        <span
          className={cn(
            "text-xs text-muted-foreground whitespace-pre-line break-words [word-break:break-word]",
            expanded ? "" : "line-clamp-2",
          )}
        >
          {notification.body}
        </span>
        <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <DateTime value={notification.createdAt} format="relative" />
          {href && (
            <span className="flex items-center gap-1 text-foreground">
              <ExternalLinkIcon className="size-3" aria-hidden />
              {targetLabel}
            </span>
          )}
        </span>
      </span>

      {!notification.read && onMarkRead && (
        <button
          type="button"
          className="self-center shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-background hover:text-foreground hover:shadow-xs transition-colors"
          title="Mark as read"
          aria-label="Mark as read"
          onClick={(e) => {
            e.stopPropagation();
            onMarkRead(notification.id);
          }}
        >
          <CheckIcon className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}
