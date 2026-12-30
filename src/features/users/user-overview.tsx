"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { toast } from "sonner";

import { DetailList, DetailSection } from "@/components/detail/detail-list";
import { Amount } from "@/components/format/amount";
import { DateTime } from "@/components/format/date-time";
import { Identifier } from "@/components/format/identifier";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { useHasPermission } from "@/features/auth/admin-context";

import { setUserMarketingEmails, type UserDetail } from "./api";
import { UpdateDobDialog } from "./update-dob-dialog";

function Check({ value, label }: { value: boolean; label: string }) {
  return (
    <Badge tone={value ? "success" : "neutral"}>
      {value ? label : `No ${label.toLowerCase()}`}
    </Badge>
  );
}

function lockedUntil(value: string | null): string | null {
  return value && new Date(value) > new Date() ? value : null;
}

export function UserOverview({ user }: { user: UserDetail }) {
  const canManageUsers = useHasPermission("users.manage");
  const queryClient = useQueryClient();
  const marketingToggle = useMutation({
    mutationFn: (unsubscribed: boolean) => setUserMarketingEmails(user.id, unsubscribed),
    onSuccess: async (res) => {
      toast.success(res.message);
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      await queryClient.invalidateQueries({ queryKey: ["user", user.id] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Could not update email preferences.");
    },
  });
  const loginLock = user.loginLockedUntil;
  const pinLock = lockedUntil(user.pinLockedUntil);
  const referrerName =
    [user.referrer?.firstName, user.referrer?.lastName].filter(Boolean).join(" ").trim() ||
    (user.referrer?.userName ? `@${user.referrer.userName}` : null);
  const storedWelcomeBonus = user.recordedPendingWelcomeBonus ?? user.welcomeBonus;
  const pendingWelcomeBonus = Math.min(3000, Number(user.welcomeBonus ?? 0));

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <DetailSection title="Profile">
        <DetailList
          items={[
            { label: "Full name", value: `${user.firstName} ${user.lastName}`.trim() },
            { label: "Username", value: user.userName ? `@${user.userName}` : null },
            { label: "Email", value: user.email },
            {
              label: "Phone",
              value: user.phoneNumber ? (
                <span className="font-mono text-xs">{user.phoneNumber}</span>
              ) : null,
            },
            { label: "Country", value: user.country },
            {
              label: "Date of birth",
              value: (
                <div className="flex items-center gap-2">
                  {user.dateOfBirth ? (
                    <DateTime value={user.dateOfBirth} format="date" />
                  ) : (
                    <span className="text-muted-foreground italic">Not set</span>
                  )}
                  <UpdateDobDialog user={user} />
                </div>
              ),
            },
            { label: "Joined", value: <DateTime value={user.createdAt} format="date" /> },
            { label: "User ID", value: <Identifier value={user.id} label="user ID" /> },
          ]}
        />
      </DetailSection>

      <DetailSection title="Balances" description="As recorded on the account.">
        <DetailList
          items={[
            {
              label: "Naira wallet",
              value: <Amount value={user.walletBalance} currency="NGN" className="text-base" />,
            },
            {
              label: "Referral balance",
              value: <Amount value={user.referralBalance} currency="NGN" />,
            },
            {
              label: "Pending welcome bonus",
              value: (
                <div className="grid gap-1">
                  <Amount value={pendingWelcomeBonus} currency="NGN" />
                  {Number(storedWelcomeBonus) > pendingWelcomeBonus && (
                    <span className="text-xs text-muted-foreground">
                      Stored pending amount <Amount value={storedWelcomeBonus} currency="NGN" /> ·
                      correction pending
                    </span>
                  )}
                </div>
              ),
            },
            {
              label: "Completed transactions",
              value: <span className="tabular-nums">{user.transactionCount || 0}</span>,
            },
            {
              label: "Lifetime volume",
              value: (
                <Amount
                  value={
                    Number(user.lifetimeVolume || 0) > 0
                      ? user.lifetimeVolume
                      : Number(user.totalTransactionVolume || 0) > 0
                        ? user.totalTransactionVolume
                        : "0"
                  }
                  currency="NGN"
                  className="font-medium"
                />
              ),
            },
          ]}
        />
        {(() => {
          const depositAccounts = user.bankDetails.filter(
            (b) => !b.bankName.toLowerCase().includes("nomba"),
          );
          if (depositAccounts.length === 0) return null;
          return (
            <div className="mt-4 border-t pt-3">
              <p className="mb-2 text-xs font-medium text-muted-foreground">Deposit account</p>
              {depositAccounts.map((bank) => (
                <DetailList
                  key={bank.accountNumber}
                  items={[
                    { label: "Bank", value: bank.bankName },
                    {
                      label: "Account number",
                      value: <Identifier value={bank.accountNumber} label="account number" />,
                    },
                    { label: "Account name", value: bank.accountName },
                  ]}
                />
              ))}
            </div>
          );
        })()}
      </DetailSection>

      <DetailSection title="Access & restrictions">
        <DetailList
          items={[
            { label: "Last sign-in", value: <DateTime value={user.lastLogin} /> },
            {
              label: "Last sign-in IP",
              value: user.lastLoginIp ? (
                <span className="font-mono text-xs">{user.lastLoginIp}</span>
              ) : null,
            },
            { label: "Sign-ins", value: <span className="tabular-nums">{user.loginCount}</span> },
            {
              label: "Account blocked",
              value: user.isBlocked ? (
                <span>
                  Yes
                  {user.blockedAt && (
                    <>
                      {" "}
                      · <DateTime value={user.blockedAt} />
                    </>
                  )}
                  {user.reasonForBlock && (
                    <span className="block text-xs text-muted-foreground">
                      {user.reasonForBlock.replace(/_/g, " ")}
                    </span>
                  )}
                </span>
              ) : (
                "No"
              ),
            },
            {
              label: "Devices with biometrics blocked",
              value: user.blockedBiometricDevices ?? "Unavailable",
            },
            { label: "Revoked devices", value: user.revokedDevices ?? "Unavailable" },
            ...(user.deviceAccess ?? []).map((device) => ({
              label: device.label || device.modelName || "Device",
              value: (
                <div className="grid gap-1">
                  <span>
                    {device.status === "TRUSTED"
                      ? "Trusted"
                      : device.status === "REVOKED"
                        ? "Revoked"
                        : "Device verification pending"}
                  </span>
                  {device.status === "REVOKED" && (
                    <span className="text-xs text-muted-foreground">
                      {device.revokedReason || "No reason recorded"}
                      {device.revokedAt && (
                        <>
                          {" "}
                          · <DateTime value={device.revokedAt} />
                        </>
                      )}
                    </span>
                  )}
                  {device.status === "PENDING_VERIFICATION" && (
                    <span className="text-xs text-muted-foreground">
                      Device email code {device.emailVerifiedAt ? "verified" : "pending"} · Device
                      phone code {device.phoneVerifiedAt ? "verified" : "pending"}
                    </span>
                  )}
                  {device.biometricEnrollment && (
                    <span className="text-xs text-muted-foreground">
                      {device.biometricEnrollment === "BLOCKED"
                        ? "Biometric enrollment blocked"
                        : device.biometricEnrollment === "NOT_REGISTERED"
                          ? "Biometrics not enrolled"
                          : device.status === "PENDING_VERIFICATION"
                            ? "Biometric sign-in requires device verification"
                            : device.status === "REVOKED"
                              ? "Biometric sign-in unavailable on this revoked device"
                              : "Biometrics enrolled"}
                      {device.lastBiometricSignInAt && (
                        <>
                          {" "}
                          · Last biometric sign-in <DateTime value={device.lastBiometricSignInAt} />
                        </>
                      )}
                    </span>
                  )}
                  {device.lastSeenAt && (
                    <span className="text-xs text-muted-foreground">
                      Last seen <DateTime value={device.lastSeenAt} />
                    </span>
                  )}
                </div>
              ),
            })),
            ...(
              user.unmatchedBiometricEnrollments ??
              user.blockedBiometricEnrollments?.map((enrollment) => ({
                ...enrollment,
                status: "BLOCKED" as const,
              })) ??
              []
            ).map((enrollment) => ({
              label: enrollment.deviceName || "Biometric enrollment",
              value: (
                <div className="grid gap-1">
                  <span>
                    {enrollment.status === "BLOCKED"
                      ? "Biometric enrollment blocked"
                      : "Biometrics enrolled"}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    No matching device verification record
                  </span>
                  {enrollment.lastUsedAt && (
                    <span className="text-xs text-muted-foreground">
                      Last biometric sign-in <DateTime value={enrollment.lastUsedAt} />
                    </span>
                  )}
                </div>
              ),
            })),
            {
              label: "Suspended",
              value: user.isSuspended ? (
                <span>
                  Yes
                  {user.suspendedAt && (
                    <>
                      {" "}
                      · <DateTime value={user.suspendedAt} />
                    </>
                  )}
                  {user.suspensionReason && (
                    <span className="block text-xs text-muted-foreground">
                      {user.suspensionReason}
                    </span>
                  )}
                </span>
              ) : (
                "No"
              ),
            },
            {
              label: "Outbound frozen",
              value: user.outboundRestricted ? (
                <span>
                  Yes
                  {user.outboundRestrictedAt && (
                    <>
                      {" "}
                      · <DateTime value={user.outboundRestrictedAt} />
                    </>
                  )}
                  {user.outboundRestrictedReason && (
                    <span className="block text-xs text-muted-foreground">
                      {user.outboundRestrictedReason}
                    </span>
                  )}
                </span>
              ) : (
                "No"
              ),
            },
            {
              label: "Third-party deposits",
              value: user.allowThirdPartyDeposits ? (
                <Badge tone="warning">Allowed (Any account)</Badge>
              ) : (
                <Badge tone="neutral">Restricted (Name match only)</Badge>
              ),
            },
            {
              label: "Newsletter & promos",
              value: (
                <div className="flex flex-wrap items-center gap-2.5">
                  <Badge tone={user.marketingEmailsUnsubscribed ? "neutral" : "success"}>
                    {user.marketingEmailsUnsubscribed ? "Unsubscribed" : "Subscribed"}
                  </Badge>
                  {canManageUsers && (
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                      <Switch
                        checked={!user.marketingEmailsUnsubscribed}
                        disabled={marketingToggle.isPending}
                        aria-label="Receive promotional and newsletter emails"
                        onCheckedChange={(checked) => {
                          marketingToggle.mutate(!checked);
                        }}
                      />
                      <span>{user.marketingEmailsUnsubscribed ? "Off" : "On"}</span>
                    </label>
                  )}
                  {user.marketingEmailsUnsubscribed && user.marketingUnsubscribedAt && (
                    <span className="text-xs text-muted-foreground">
                      since <DateTime value={user.marketingUnsubscribedAt} format="date" />
                    </span>
                  )}
                </div>
              ),
            },
            {
              label: "Sign-in lock",
              value: loginLock ? (
                <>
                  Email verification required · Locked since <DateTime value={loginLock} />
                </>
              ) : (
                `None (${user.loginAttempts} failed attempts)`
              ),
            },
            {
              label: "PIN lock",
              value: pinLock ? (
                <>
                  Until <DateTime value={pinLock} />
                </>
              ) : (
                `None (${user.pinAttempts} failed attempts)`
              ),
            },
          ]}
        />
      </DetailSection>

      <DetailSection title="Verification">
        <div className="flex flex-wrap gap-1.5">
          <Check value={user.isConfirmed} label="Email confirmed" />
          <Check value={user.hasVerifiedBVN} label="BVN verified" />
          <Check value={user.hasVerifiedNIN} label="NIN verified" />
          <Check value={user.hasVerifiedAddress} label="Address verified" />
          <Check value={user.hasVerifiedLiveness} label="Liveness passed" />
          <Check value={user.hasActivated2FA} label="2FA enabled" />
        </div>
        <DetailList
          className="mt-3"
          items={[
            { label: "KYC level", value: <span className="tabular-nums">{user.level}</span> },
            {
              label: "Government ID",
              value:
                user.hasVerifiedGovernmentId && user.hasVerifiedGovernmentId !== "NOT-SUBMITTED"
                  ? user.hasVerifiedGovernmentId.replace(/[-_]/g, " ").toLowerCase()
                  : "not submitted",
            },
            {
              label: "Referral code",
              value: user.referralCode ? (
                <span className="font-mono text-xs">{user.referralCode}</span>
              ) : null,
            },
            {
              label: "Referred by",
              value: user.referredById ? (
                <Link href={`/users/${user.referredById}`} className="hover:underline">
                  {referrerName || "View referrer"}
                </Link>
              ) : null,
            },
          ]}
        />
      </DetailSection>
    </div>
  );
}
