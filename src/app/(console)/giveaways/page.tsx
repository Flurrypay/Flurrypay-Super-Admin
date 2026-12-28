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
        description="Review past campaigns and issue spendable Naira deposits to verified customers."
      />
      <GiveawaysView />
    </AccessGuard>
  );
}
