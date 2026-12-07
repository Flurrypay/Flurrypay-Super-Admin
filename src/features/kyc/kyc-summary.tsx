"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmActionDialog } from "@/components/confirm/confirm-action-dialog";
import { DetailList, DetailSection } from "@/components/detail/detail-list";
import { Amount } from "@/components/format/amount";
import { DateTime } from "@/components/format/date-time";
import { Identifier } from "@/components/format/identifier";
import { resolveStatus, StatusBadge } from "@/components/status/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useHasPermission, useIsSuperAdmin } from "@/features/auth/admin-context";
import { humanizeEnum } from "@/lib/format";

import { AdjustLimitDialog } from "./adjust-limit-dialog";
import {
  approveKycLevel,
  doesRegistryNameMatchAccount,
  type KycLevel,
  type KycProfile,
  rejectKycLevel,
} from "./api";
import { KycDocument } from "./kyc-document";
import { KYC_LEVEL_INFO, KYC_STATUS } from "./labels";

type Decision = { level: KycLevel; kind: "approve" | "reject" } | null;

interface KycSummaryProps {
  profile: KycProfile;
  customerName: string;
}

export function KycSummary({ profile, customerName }: KycSummaryProps) {
  const canReview = useHasPermission("kyc.review");
  const isSuperAdmin = useIsSuperAdmin();
  const queryClient = useQueryClient();
  const [decision, setDecision] = useState<Decision>(null);
  const [adjustLimitOpen, setAdjustLimitOpen] = useState(false);

  const decide = useMutation({
    mutationFn: ({
      level,
      kind,
      reason,
      twoFACode,
    }: {
      level: KycLevel;
      kind: "approve" | "reject";
      reason: string;
      twoFACode: string;
    }) => {
      if (kind === "approve") {
        return approveKycLevel(profile.userId, level, twoFACode);
      }
      return rejectKycLevel(profile.userId, level, reason, twoFACode);
    },
    onSuccess: async (_data, { level, kind }) => {
      toast.success(
        `Level ${level} ${kind === "approve" ? "verified" : "rejected"} for ${customerName}`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["kyc-queue"] }),
        queryClient.invalidateQueries({ queryKey: ["user-kyc", profile.userId] }),
        queryClient.invalidateQueries({ queryKey: ["user", profile.userId] }),
        queryClient.invalidateQueries({ queryKey: ["users"] }),
      ]);
    },
  });

  const actions = (level: KycLevel, status: string) => {
    if (!canReview && !isSuperAdmin) return null;
    const isVerified = status === "VERIFIED";

    if (level === 3 && status === "PENDING") {
      return (
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setDecision({ level, kind: "reject" });
            }}
          >
            <XIcon aria-hidden />
            Reject
          </Button>
          <Button
            size="sm"
            disabled={!profile.level3.canApprove && !isSuperAdmin}
            onClick={() => {
              setDecision({ level, kind: "approve" });
            }}
          >
            <CheckIcon aria-hidden />
            Approve
          </Button>
        </div>
      );
    }

    if (!isVerified && (isSuperAdmin || canReview)) {
      return (
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setDecision({ level, kind: "approve" });
            }}
          >
            <CheckIcon aria-hidden />
            Verify Level {level}
          </Button>
        </div>
      );
    }

    return null;
  };

  const { level1, level2, level3 } = profile;
  const verifiedName = [
    level1.verifiedFirstName,
    level1.verifiedMiddleName,
    level1.verifiedLastName,
  ]
    .filter(Boolean)
    .join(" ");

  const level1EffectiveStatus =
    level1.status === "VERIFIED" || level1.providerVerified || profile.currentLevel >= 1
      ? "VERIFIED"
      : level1.status;
  const level2EffectiveStatus =
    level2.status === "VERIFIED" || level2.identityMatched || profile.currentLevel >= 2
      ? "VERIFIED"
      : level2.status;
  const isLevel1Verified = level1EffectiveStatus === "VERIFIED";
  const isLevel2Verified = level2EffectiveStatus === "VERIFIED";
  const showNameMismatch = Boolean(
    level1.nameMismatch &&
    verifiedName &&
    !doesRegistryNameMatchAccount(customerName, verifiedName),
  );
  const filteredMissingSteps = (profile.review?.missingSteps ?? []).filter((step) => {
    if (isLevel1Verified && step.toLowerCase().includes("verify bvn")) return false;
    if (isLevel2Verified && step.toLowerCase().includes("verify nin")) return false;
    return true;
  });

  return (
    <div className="grid gap-4">
      {(level3.status === "PENDING" || profile.review?.legacySubmission) &&
        filteredMissingSteps.length > 0 && (
          <section
            className="rounded-xl border border-warning/25 bg-warning/5 p-4"
            aria-label="Required verification steps"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">
                {profile.review?.legacySubmission
                  ? "Legacy submission · follow-up required"
                  : "Customer action required"}
              </h3>
              <span className="text-xs text-muted-foreground">Current tier retained</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              {profile.review?.retainedAddressDocument
                ? "The existing address document is retained and available below. "
                : ""}
              Complete the missing steps before a new Level 3 decision.
            </p>
            <ol className="mt-3 grid gap-2">
              {filteredMissingSteps.map((step, index) => (
                <li key={step} className="flex gap-2 text-xs">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full border bg-background font-medium">
                    {index + 1}
                  </span>
                  <span className="pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
      {(profile.level3.frontUrl || profile.level3.backUrl) && (
        <DetailSection
          title="Previous verification documents"
          description="Retained records from the earlier flow; these do not replace the current identity and live-capture checks."
        >
          <div className="flex flex-wrap gap-4">
            <KycDocument location={profile.level3.frontUrl} label="Previous ID front" />
            <KycDocument location={profile.level3.backUrl} label="Previous ID back" />
          </div>
        </DetailSection>
      )}

      <DetailSection
        title="Limits"
        actions={
          isSuperAdmin ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setAdjustLimitOpen(true);
              }}
            >
              Override limits
            </Button>
          ) : null
        }
      >
        <DetailList
          columns={2}
          items={[
            {
              label: "Current level",
              value: <span className="tabular-nums">{profile.currentLevel}</span>,
            },
            {
              label: "Daily withdrawal limit",
              value: <Amount value={profile.dailyWithdrawalLimit} currency="NGN" />,
            },
            {
              label: "Airtime daily limit",
              value: (
                <Amount value={profile.utilityLimits?.effective.airtime ?? 10_000} currency="NGN" />
              ),
              hint:
                profile.utilityLimits?.overrides.airtime != null
                  ? "Custom override"
                  : "Platform default",
            },
            {
              label: "Data daily limit",
              value: (
                <Amount value={profile.utilityLimits?.effective.data ?? 50_000} currency="NGN" />
              ),
              hint:
                profile.utilityLimits?.overrides.data != null
                  ? "Custom override"
                  : "Platform default",
            },
            {
              label: "Electricity daily limit",
              value: (
                <Amount
                  value={profile.utilityLimits?.effective.electricity ?? 50_000}
                  currency="NGN"
                />
              ),
              hint:
                profile.utilityLimits?.overrides.electricity != null
                  ? "Custom override"
                  : "Platform default",
            },
            {
              label: "Cable TV daily limit",
              value: (
                <Amount value={profile.utilityLimits?.effective.cable ?? 30_000} currency="NGN" />
              ),
              hint:
                profile.utilityLimits?.overrides.cable != null
                  ? "Custom override"
                  : "Platform default",
            },
            { label: "Last reviewed", value: <DateTime value={profile.lastReviewAt} /> },
            {
              label: "Reviewed by",
              value: (
                <Identifier value={profile.lastReviewedBy} truncate label="administrator ID" />
              ),
            },
          ]}
        />
      </DetailSection>

      {(level3.status === "PENDING" || profile.review?.legacySubmission) &&
        (!isLevel1Verified || !isLevel2Verified) && (
          <Alert tone="warning">
            <AlertDescription>
              Historical tiers remain on record. Complete the linked automatic BVN and NIN checks
              before a new Level 3 approval.
            </AlertDescription>
          </Alert>
        )}
      <DetailSection
        title={KYC_LEVEL_INFO[1].title}
        description={KYC_LEVEL_INFO[1].description}
        actions={actions(1, level1EffectiveStatus)}
      >
        {showNameMismatch && (
          <Alert tone="warning" className="mb-3">
            <TriangleAlertIcon aria-hidden />
            <AlertDescription className="text-foreground">
              The registry name does not match the name on the account.
            </AlertDescription>
          </Alert>
        )}
        <DetailList
          columns={2}
          items={[
            {
              label: "Status",
              value: <StatusBadge status={resolveStatus(KYC_STATUS, level1EffectiveStatus)} />,
            },
            {
              label: "BVN verified",
              value: <DateTime value={level1.bvnVerifiedAt ?? level1.verifiedAt} />,
            },
            {
              label: "BVN",
              value: level1.bvnLast4
                ? `•••••••${level1.bvnLast4}`
                : level1.identityNumberLast4
                  ? `•••••••${level1.identityNumberLast4}`
                  : null,
              hideWhenEmpty: true,
            },
            { label: "Registry name", value: verifiedName || null },
            { label: "Registry birth date", value: level1.verifiedBirthdate },
            { label: "Registry gender", value: level1.verifiedGender },
          ]}
        />
      </DetailSection>

      <DetailSection
        title={KYC_LEVEL_INFO[2].title}
        description={KYC_LEVEL_INFO[2].description}
        actions={actions(2, level2EffectiveStatus)}
      >
        <DetailList
          columns={2}
          items={[
            {
              label: "Status",
              value: <StatusBadge status={resolveStatus(KYC_STATUS, level2EffectiveStatus)} />,
            },
            { label: "NIN", value: level2.ninLast4 ? `•••••••${level2.ninLast4}` : null },
            {
              label: "BVN ↔ NIN",
              value:
                level2.identityMatched || (isLevel1Verified && isLevel2Verified)
                  ? "Identity details matched"
                  : "Linked verification required",
            },
            {
              label: "Verified",
              value: <DateTime value={level2.ninVerifiedAt ?? level2.verifiedAt} />,
            },
          ]}
        />
      </DetailSection>
      <DetailSection
        title={KYC_LEVEL_INFO[3].title}
        description={KYC_LEVEL_INFO[3].description}
        actions={actions(3, level3.status)}
      >
        {level3.status === "PENDING" && !level3.canApprove && (
          <Alert tone="warning" className="mb-3">
            <AlertDescription>
              Approval requires linked BVN/NIN checks, a server-verified live capture matched to
              NIN, and a proof-of-address document.
            </AlertDescription>
          </Alert>
        )}
        <DetailList
          columns={2}
          items={[
            {
              label: "Status",
              value: <StatusBadge status={resolveStatus(KYC_STATUS, level3.status)} />,
            },
            { label: "Verified", value: <DateTime value={level3.verifiedAt} /> },
            {
              label: "Live identity check",
              value:
                level3.livenessCheckPassed ||
                level3.identityReference === "VERIFIED_NIN" ||
                (typeof level3.livenessScore === "number" && level3.livenessScore >= 80) ||
                (typeof level3.faceMatchScore === "number" && level3.faceMatchScore >= 80)
                  ? "Passed against verified NIN"
                  : "Not verified",
            },
            { label: "Face match score", value: level3.faceMatchScore },
            { label: "Liveness score", value: level3.livenessScore },
            { label: "Provider", value: level3.livenessProvider },
            {
              label: "Biometric check time",
              value: <DateTime value={level3.livenessVerifiedAt} />,
            },
            {
              label: "Document type",
              value: level3.proofOfAddressType ? humanizeEnum(level3.proofOfAddressType) : null,
            },
            { label: "Address", value: level3.residentialAddress },
            { label: "Rejection reason", value: level3.rejectionReason, hideWhenEmpty: true },
          ]}
        />
        <div className="mt-4 flex flex-wrap gap-4">
          <KycDocument location={level3.documentUrl} label="Proof of address" />
          {level2.verifiedPhotoUrl && (
            <KycDocument
              location={
                /^(https?:|data:|private[/:])/.test(level2.verifiedPhotoUrl)
                  ? level2.verifiedPhotoUrl
                  : `data:image/jpeg;base64,${level2.verifiedPhotoUrl}`
              }
              label="Verified NIN registry photograph"
            />
          )}
          {level3.livenessUrl ? (
            <KycDocument location={level3.livenessUrl} label="Provider live capture" />
          ) : (
            <div className="flex h-40 w-48 flex-col items-center justify-center rounded-md border border-dashed bg-muted/20 p-3 text-center text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Provider live capture</span>
              <span className="mt-1 text-[11px] text-muted-foreground">Not uploaded</span>
            </div>
          )}
        </div>
      </DetailSection>

      <ConfirmActionDialog
        open={decision !== null}
        onOpenChange={(open) => {
          if (!open) setDecision(null);
        }}
        title={
          decision?.kind === "approve"
            ? `Approve level ${decision.level}`
            : `Reject level ${decision?.level ?? ""}`
        }
        target={
          <span className="grid">
            <span className="font-medium">{customerName}</span>
            <span className="text-xs text-muted-foreground">
              {decision ? KYC_LEVEL_INFO[decision.level].title : ""}
            </span>
          </span>
        }
        impact={
          decision?.kind === "approve"
            ? "The customer moves to this level and their withdrawal limit rises. Recorded in the audit log."
            : "The level is marked rejected. The customer sees your reason and can resubmit."
        }
        confirmLabel={decision?.kind === "approve" ? "Approve" : "Reject"}
        tone={decision?.kind === "reject" ? "danger" : "default"}
        reason={
          decision?.kind === "reject"
            ? {
                required: true,
                minLength: 10,
                label: "Reason shown to the customer",
                hint: "Be specific about what to fix.",
              }
            : undefined
        }
        // A level decision changes how much the customer may withdraw per day,
        // so the API requires a fresh authenticator code alongside kyc.review.
        stepUp={{ twoFactor: true }}
        onConfirm={({ reason, twoFACode }) => {
          if (!decision) return Promise.resolve();
          return decide.mutateAsync({
            level: decision.level,
            kind: decision.kind,
            reason,
            twoFACode: twoFACode ?? "",
          });
        }}
      />

      <AdjustLimitDialog
        open={adjustLimitOpen}
        onOpenChange={setAdjustLimitOpen}
        userId={profile.userId}
        customerName={customerName}
        currentLevel={profile.currentLevel}
        level3Status={profile.level3.status}
        currentLimit={profile.dailyWithdrawalLimit}
        utilityLimits={profile.utilityLimits}
      />
    </div>
  );
}
