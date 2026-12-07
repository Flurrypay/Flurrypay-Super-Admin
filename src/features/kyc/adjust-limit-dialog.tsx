"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcwIcon, ShieldAlertIcon, ShieldCheckIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Field, FormDialog } from "@/components/confirm/form-dialog";
import { Amount } from "@/components/format/amount";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

import {
  DEFAULT_UTILITY_DAILY_LIMITS,
  fetchUserKyc,
  overrideUserLimit,
  type UtilityLimits,
} from "./api";

interface AdjustLimitDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  customerName: string;
  currentLevel?: number;
  level3Status?: string;
  currentLimit?: number | string | null;
  utilityLimits?: UtilityLimits | null;
}

type UtilityKey = "airtime" | "data" | "electricity" | "cable";

const UTILITY_FIELDS: Array<{
  key: UtilityKey;
  label: string;
  defaultLimit: number;
  presets: number[];
}> = [
  {
    key: "airtime",
    label: "Airtime daily limit",
    defaultLimit: DEFAULT_UTILITY_DAILY_LIMITS.airtime,
    presets: [25_000, 50_000, 100_000, 200_000],
  },
  {
    key: "data",
    label: "Data daily limit",
    defaultLimit: DEFAULT_UTILITY_DAILY_LIMITS.data,
    presets: [100_000, 200_000, 500_000],
  },
  {
    key: "electricity",
    label: "Electricity daily limit",
    defaultLimit: DEFAULT_UTILITY_DAILY_LIMITS.electricity,
    presets: [100_000, 200_000, 500_000],
  },
  {
    key: "cable",
    label: "Cable TV daily limit",
    defaultLimit: DEFAULT_UTILITY_DAILY_LIMITS.cable,
    presets: [50_000, 100_000, 200_000],
  },
];

const WITHDRAWAL_PRESETS = [
  { label: "₦500k", value: 500_000 },
  { label: "₦1M", value: 1_000_000 },
  { label: "₦2M", value: 2_000_000 },
  { label: "₦5M", value: 5_000_000 },
  { label: "₦10M", value: 10_000_000 },
  { label: "₦20M", value: 20_000_000 },
  { label: "₦50M", value: 50_000_000 },
];

function parsePositiveNaira(raw: string): number | null {
  const cleaned = raw.replace(/[^0-9.]/g, "").trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function AdjustLimitDialog({
  open,
  onOpenChange,
  userId,
  customerName,
  currentLevel: propLevel,
  level3Status: propLevel3Status,
  currentLimit: propCurrentLimit,
  utilityLimits: propUtilityLimits,
}: AdjustLimitDialogProps) {
  const queryClient = useQueryClient();

  const needsFetch = open && (propCurrentLimit === undefined || propUtilityLimits === undefined);
  const kycQuery = useQuery({
    queryKey: ["user-kyc", userId],
    queryFn: ({ signal }) => fetchUserKyc(userId, signal),
    enabled: needsFetch,
  });

  const resolvedLevel = propLevel ?? kycQuery.data?.profile?.currentLevel ?? 0;
  const resolvedLevel3Status =
    propLevel3Status ?? kycQuery.data?.profile?.level3.status ?? "NOT_STARTED";
  const resolvedLimitNum = Number(
    propCurrentLimit ?? kycQuery.data?.profile?.dailyWithdrawalLimit ?? 0,
  );
  const resolvedUtilities: UtilityLimits | null =
    propUtilityLimits ??
    kycQuery.data?.utilityLimits ??
    kycQuery.data?.profile?.utilityLimits ??
    null;

  const [limitDraft, setLimitDraft] = useState<string | null>(null);
  const [resetWithdrawal, setResetWithdrawal] = useState(false);
  const [utilityDrafts, setUtilityDrafts] = useState<Partial<Record<UtilityKey, string>>>({});
  const [utilityResets, setUtilityResets] = useState<Record<UtilityKey, boolean>>({
    airtime: false,
    data: false,
    electricity: false,
    cable: false,
  });
  const [note, setNote] = useState<string>("");
  const [twoFACode, setTwoFACode] = useState<string>("");

  const resetForm = () => {
    setLimitDraft(null);
    setResetWithdrawal(false);
    setUtilityDrafts({});
    setUtilityResets({ airtime: false, data: false, electricity: false, cable: false });
    setNote("");
    setTwoFACode("");
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) resetForm();
    onOpenChange(next);
  };

  const limitStr = limitDraft ?? (resolvedLimitNum > 0 ? String(resolvedLimitNum) : "");
  const getUtilityInput = (key: UtilityKey) =>
    utilityDrafts[key] ??
    (resolvedUtilities?.overrides[key] != null ? String(resolvedUtilities.overrides[key]) : "");

  const parsedLimit = parsePositiveNaira(limitStr);
  const withdrawalChanged =
    resetWithdrawal || (parsedLimit !== null && parsedLimit !== resolvedLimitNum);

  const buildUtilityPayload = ():
    | {
        airtime?: number | null;
        data?: number | null;
        electricity?: number | null;
        cable?: number | null;
      }
    | undefined => {
    const out: Partial<Record<UtilityKey, number | null>> = {};
    for (const { key } of UTILITY_FIELDS) {
      const existing = resolvedUtilities?.overrides[key] ?? null;
      if (utilityResets[key]) {
        if (existing !== null) out[key] = null;
        continue;
      }
      const trimmed = getUtilityInput(key).trim();
      if (!trimmed) {
        if (existing !== null) out[key] = null;
        continue;
      }
      const parsed = parsePositiveNaira(trimmed);
      if (parsed !== null && parsed !== existing) {
        out[key] = parsed;
      }
    }
    return Object.keys(out).length > 0 ? out : undefined;
  };

  const adjustMutation = useMutation({
    mutationFn: async () => {
      const utilityPayload = buildUtilityPayload();
      return overrideUserLimit({
        userId,
        ...(withdrawalChanged ? { dailyLimit: resetWithdrawal ? null : parsedLimit } : {}),
        ...(utilityPayload ? { utilityLimits: utilityPayload } : {}),
        note: note.trim(),
        twoFACode: twoFACode.trim(),
      });
    },
    onSuccess: async () => {
      toast.success(`Limits updated for ${customerName}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["user-kyc", userId] }),
        queryClient.invalidateQueries({ queryKey: ["user", userId] }),
        queryClient.invalidateQueries({ queryKey: ["users"] }),
        queryClient.invalidateQueries({ queryKey: ["audit-log"] }),
      ]);
      resetForm();
      onOpenChange(false);
    },
  });

  function validate(): string | null {
    const utilityPayload = buildUtilityPayload();

    for (const { key, label } of UTILITY_FIELDS) {
      if (utilityResets[key]) continue;
      const trimmed = getUtilityInput(key).trim();
      if (trimmed && parsePositiveNaira(trimmed) === null) {
        return `Enter a valid positive amount for ${label.toLowerCase()}.`;
      }
    }
    if (!resetWithdrawal && limitStr.trim() && parsedLimit === null) {
      return "Please enter a valid positive daily withdrawal limit.";
    }
    if (!withdrawalChanged && !utilityPayload) {
      return "Change at least one withdrawal or utility limit before applying.";
    }
    if (!note.trim() || note.trim().length < 5) {
      return "Please provide a reason / note for the limit override (minimum 5 characters).";
    }
    if (!/^\d{6}$/.test(twoFACode.trim())) {
      return "A valid 6-digit authenticator code (2FA) is required for Super Admin limit overrides.";
    }
    return null;
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Override user limits"
      description={
        <span>
          Override daily withdrawal and utilities limits (airtime, data, electricity, cable TV) for{" "}
          <strong className="font-semibold text-foreground">{customerName}</strong>. Changes apply
          immediately and are recorded in the audit log.
        </span>
      }
      submitLabel="Apply limit override"
      validate={validate}
      onSubmit={() => adjustMutation.mutateAsync()}
    >
      <div className="grid max-h-[65vh] gap-4 overflow-y-auto py-1 pr-1">
        {needsFetch && kycQuery.isPending ? (
          <Skeleton className="h-40" />
        ) : (
          <>
            {resolvedLevel === 0 && (
              <Alert tone="warning">
                <ShieldAlertIcon aria-hidden />
                <AlertTitle>Unverified account (Level 0)</AlertTitle>
                <AlertDescription>
                  This customer has not completed Level 1 KYC yet. Daily withdrawal overrides only
                  take effect once Level 1+ KYC is active.
                </AlertDescription>
              </Alert>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 p-3 text-xs">
              <div>
                <span className="text-muted-foreground">Current withdrawal limit:</span>{" "}
                <span className="font-semibold">
                  <Amount value={resolvedLimitNum} currency="NGN" />
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">KYC tier:</span>{" "}
                <span className="font-semibold">
                  Level {resolvedLevel}
                  {resolvedLevel >= 3 ? ` · ${resolvedLevel3Status}` : ""}
                </span>
              </div>
            </div>

            {/* Section 1: Daily Withdrawal / Spend Limit */}
            <Field
              id="dailyLimit"
              label="Daily withdrawal / spend limit (NGN)"
              hint={
                resetWithdrawal
                  ? "Will reset back to the customer's KYC tier baseline."
                  : "Applies to bank withdrawals, crypto buys/sends, and total daily spend. Leave unchanged to keep current limit."
              }
            >
              <div className="grid gap-2">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-sm text-muted-foreground">
                      ₦
                    </span>
                    <Input
                      id="dailyLimit"
                      type="number"
                      min={1000}
                      step={50000}
                      disabled={resetWithdrawal}
                      value={limitStr}
                      onChange={(e) => {
                        setResetWithdrawal(false);
                        setLimitDraft(e.target.value);
                      }}
                      className="pl-7"
                      placeholder="e.g. 5,000,000"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={resetWithdrawal ? "secondary" : "outline"}
                    onClick={() => {
                      setResetWithdrawal((prev) => !prev);
                    }}
                    title="Reset withdrawal limit to KYC tier default"
                  >
                    <RotateCcwIcon aria-hidden className="mr-1 size-3.5" />
                    {resetWithdrawal ? "Resetting" : "Reset"}
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WITHDRAWAL_PRESETS.map((preset) => (
                    <Button
                      key={preset.value}
                      type="button"
                      size="sm"
                      variant={
                        !resetWithdrawal && parsedLimit === preset.value ? "secondary" : "outline"
                      }
                      className="h-7 text-xs"
                      onClick={() => {
                        setResetWithdrawal(false);
                        setLimitDraft(String(preset.value));
                      }}
                    >
                      {preset.label}
                    </Button>
                  ))}
                </div>
              </div>
            </Field>

            {/* Section 2: Utilities Daily Limits */}
            <div className="grid gap-3 rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium text-foreground">Daily utilities limits (NGN)</p>
                <p className="text-xs text-muted-foreground">
                  Override per-category daily caps for airtime, data, electricity, or cable TV.
                  Leave blank to use the platform default.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {UTILITY_FIELDS.map(({ key, label, defaultLimit, presets }) => {
                  const existingOverride = resolvedUtilities?.overrides[key] ?? null;
                  const effectiveVal = resolvedUtilities?.effective[key] ?? defaultLimit;
                  const isResetting = utilityResets[key];

                  return (
                    <div key={key} className="grid gap-1.5 rounded-md border bg-muted/20 p-2.5">
                      <div className="flex items-center justify-between gap-1">
                        <label
                          htmlFor={`utility-limit-${key}`}
                          className="text-xs font-medium text-foreground"
                        >
                          {label}
                        </label>
                        {existingOverride !== null && !isResetting ? (
                          <Badge tone="info" className="h-4 px-1.5 text-[10px]">
                            Custom: ₦{existingOverride.toLocaleString("en-NG")}
                          </Badge>
                        ) : (
                          <span className="text-[10px] text-muted-foreground">
                            Default: ₦{defaultLimit.toLocaleString("en-NG")}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <div className="relative flex-1">
                          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-2.5 text-xs text-muted-foreground">
                            ₦
                          </span>
                          <Input
                            id={`utility-limit-${key}`}
                            type="number"
                            min={1000}
                            step={5000}
                            disabled={isResetting}
                            value={getUtilityInput(key)}
                            onChange={(e) => {
                              setUtilityResets((prev) => ({ ...prev, [key]: false }));
                              setUtilityDrafts((prev) => ({ ...prev, [key]: e.target.value }));
                            }}
                            className="h-8 pl-6 text-xs"
                            placeholder={`Default ${effectiveVal.toLocaleString("en-NG")}`}
                          />
                        </div>
                        {existingOverride !== null && (
                          <Button
                            type="button"
                            size="sm"
                            variant={isResetting ? "secondary" : "ghost"}
                            className="h-8 px-2 text-xs"
                            onClick={() => {
                              setUtilityResets((prev) => {
                                const next = !prev[key];
                                if (next) {
                                  setUtilityDrafts((curr) => ({ ...curr, [key]: "" }));
                                }
                                return { ...prev, [key]: next };
                              });
                            }}
                            title={`Reset ${label} to default`}
                          >
                            <RotateCcwIcon aria-hidden className="size-3" />
                          </Button>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {presets.map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => {
                              setUtilityResets((prev) => ({ ...prev, [key]: false }));
                              setUtilityDrafts((prev) => ({ ...prev, [key]: String(val) }));
                            }}
                            className="rounded border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground hover:border-foreground/40 hover:text-foreground"
                          >
                            ₦{val >= 1000 ? `${val / 1000}k` : val}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <Field
              id="reasonNote"
              label="Reason for limit override"
              hint="Required for audit logging and risk compliance."
            >
              <Textarea
                id="reasonNote"
                rows={2}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                }}
                placeholder="e.g. Verified merchant/power user requesting higher airtime and bank withdrawal limits"
              />
            </Field>

            <Field
              id="twoFACode"
              label="Authenticator Code (2FA)"
              hint="Enter the 6-digit code from your authenticator app to authorize this override."
            >
              <div className="relative">
                <ShieldCheckIcon
                  aria-hidden
                  className="pointer-events-none absolute inset-y-0 left-3 my-auto size-4 text-muted-foreground"
                />
                <Input
                  id="twoFACode"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={twoFACode}
                  onChange={(e) => {
                    setTwoFACode(e.target.value.replace(/\D/g, "").slice(0, 6));
                  }}
                  className="pl-9 font-mono tracking-widest"
                  placeholder="000000"
                />
              </div>
            </Field>
          </>
        )}
      </div>
    </FormDialog>
  );
}
