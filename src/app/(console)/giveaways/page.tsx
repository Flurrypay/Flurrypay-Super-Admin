import type { Metadata } from "next";

import { AccessGuard } from "@/components/layout/access-guard";
import { PageHeader } from "@/components/layout/page-header";
import { GiveawaysView } from "@/features/giveaways/giveaways-view";

export const metadata: Metadata = { title: "Giveaways" };

export default function GiveawaysPage() {
  return (
    <AccessGuard rule="authenticated">
      <PageHeader
        title="Giveaways"
        description="Review campaign history. Super Admins can issue controlled rewards and track each recipient's buy-and-sell unlock progress."
      />
      <GiveawaysView />
    </AccessGuard>
  );
}
