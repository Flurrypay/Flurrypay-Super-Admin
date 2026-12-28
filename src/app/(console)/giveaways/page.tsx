import type { Metadata } from "next";

import { AccessGuard } from "@/components/layout/access-guard";
import { PageHeader } from "@/components/layout/page-header";
import { GiveawaysView } from "@/features/giveaways/giveaways-view";

export const metadata: Metadata = { title: "Giveaways" };

export default function GiveawaysPage() {
  return (
    <AccessGuard rule={{ superAdmin: true }}>
      <PageHeader
        title="Giveaways"
        description="Issue controlled rewards and track each recipient's buy-and-sell unlock progress."
      />
      <GiveawaysView />
    </AccessGuard>
  );
}
