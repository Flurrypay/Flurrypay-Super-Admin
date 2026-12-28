import type { Metadata } from "next";

import { AccessGuard } from "@/components/layout/access-guard";
import { PageHeader } from "@/components/layout/page-header";
import { LeaderboardView } from "@/features/leaderboard/leaderboard-view";

export const metadata: Metadata = { title: "Leaderboard" };

export default function LeaderboardPage() {
  return (
    <AccessGuard rule={{ superAdmin: true }}>
      <PageHeader
        title="Leaderboard"
        description="Compare customer activity, creator conversions and tracked staff outcomes."
      />
      <LeaderboardView />
    </AccessGuard>
  );
}
