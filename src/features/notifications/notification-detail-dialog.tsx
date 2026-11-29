"use client";

import {
  CircleAlertIcon,
  CircleCheckIcon,
  ExternalLinkIcon,
  InfoIcon,
  TriangleAlertIcon,
} from "lucide-react";
import type { Route } from "next";

import { DateTime } from "@/components/format/date-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { type AdminNotification, notificationTarget } from "./api";

const TYPE_CONFIG = {
  success: { icon: CircleCheckIcon, tone: "success" as const, label: "Success" },
  info: { icon: InfoIcon, tone: "info" as const, label: "Info" },
  warning: { icon: TriangleAlertIcon, tone: "warning" as const, label: "Warning" },
  error: { icon: CircleAlertIcon, tone: "danger" as const, label: "Error" },
} as const;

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
  notification: AdminNotification | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onToggleRead?: (notification: AdminNotification) => void;
  onNavigate?: (href: Route) => void;
}

export function NotificationDetailDialog({
  notification,
  open,
  onOpenChange,
  onToggleRead,
  onNavigate,
}: Props) {
  if (!notification) return null;

  const typeConfig = TYPE_CONFIG[notification.type] ?? TYPE_CONFIG.info;
  const TypeIcon = typeConfig.icon;
  const href = notificationTarget(notification);
  const targetLabel = notification.entityType
    ? (TARGET_LABEL[notification.entityType] ?? "Open")
    : "Open";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg sm:max-w-xl">
        <DialogHeader className="gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={typeConfig.tone}>
              <TypeIcon className="size-3" aria-hidden />
              {typeConfig.label}
            </Badge>
            {notification.priority === "high" && <Badge tone="danger">High Priority</Badge>}
            {notification.priority === "medium" && <Badge tone="neutral">Medium Priority</Badge>}
            {notification.priority === "low" && <Badge tone="neutral">Low Priority</Badge>}
            {notification.read ? (
              <Badge tone="neutral">Read</Badge>
            ) : (
              <Badge tone="accent">Unread</Badge>
            )}
            <span className="ml-auto text-xs text-muted-foreground">
              <DateTime value={notification.createdAt} format="datetime" />
            </span>
          </div>
          <DialogTitle className="text-left text-base sm:text-lg break-words [word-break:break-word]">
            {notification.title}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Notification details and message content
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] overflow-y-auto rounded-md border bg-muted/30 p-3 text-sm leading-relaxed break-words whitespace-pre-wrap [word-break:break-word] text-foreground">
          {notification.body}
        </div>

        <DialogFooter className="flex-row items-center justify-between gap-2 pt-2 sm:justify-between">
          <div>
            {onToggleRead && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onToggleRead(notification);
                }}
              >
                {notification.read ? "Mark as unread" : "Mark as read"}
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            {href && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  onOpenChange(false);
                  if (onNavigate) {
                    onNavigate(href);
                  }
                }}
              >
                <ExternalLinkIcon className="size-3.5" aria-hidden />
                {targetLabel}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              Close
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
