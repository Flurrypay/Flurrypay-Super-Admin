import { describe, expect, it } from "vitest";

import { navigation } from "@/config/navigation";
import {
  ADMIN_ROLES,
  canAccess,
  hasPermission,
  PERMISSION_INFO,
} from "@/features/auth/permissions";

describe("permission mirror", () => {
  it("lets super admins bypass the permission list, like the API", () => {
    expect(hasPermission({ role: "superAdmin", permissions: [] }, "wallets.withdraw")).toBe(true);
  });

  it("requires explicit grants for staff", () => {
    const staff = { role: "admin" as const, permissions: ["users.view"] };
    expect(hasPermission(staff, "users.view")).toBe(true);
    expect(hasPermission(staff, "users.manage")).toBe(false);
    expect(canAccess(staff, { superAdmin: true })).toBe(false);
    expect(canAccess(staff, "authenticated")).toBe(true);
    expect(canAccess(null, "authenticated")).toBe(false);
  });

  it("shows leaderboard and giveaway history to every signed-in admin role", () => {
    const growthItems = navigation.find((group) => group.label === "Growth")?.items ?? [];
    const leaderboard = growthItems.find((item) => item.id === "leaderboard");
    const giveaways = growthItems.find((item) => item.id === "giveaways");

    if (!leaderboard || !giveaways) {
      throw new Error("Growth navigation entries are missing.");
    }

    for (const role of ADMIN_ROLES) {
      const admin = { role, permissions: [] };
      expect(canAccess(admin, leaderboard.access)).toBe(true);
      expect(canAccess(admin, giveaways.access)).toBe(true);
    }
  });

  it("never offers company withdrawals to staff", () => {
    expect(PERMISSION_INFO["wallets.withdraw"].grantable).toBe(false);
    expect(PERMISSION_INFO["transactions.reverse"].grantable).toBe(true);
    expect(Object.values(PERMISSION_INFO).filter((p) => p.grantable)).toHaveLength(13);
  });
});
