import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GiveawaysView } from "@/features/giveaways/giveaways-view";

const adminState = vi.hoisted(() => ({ current: { role: "admin", permissions: [] as string[] } }));
const giveawayApi = vi.hoisted(() => ({
  createGiveawayCampaign: vi.fn(),
  fetchGiveawayHistory: vi.fn(),
  searchGiveawayRecipients: vi.fn(),
}));

vi.mock("@/features/auth/admin-context", () => ({
  useAdmin: () => adminState.current,
}));
vi.mock("@/features/giveaways/api", () => giveawayApi);

function renderAs(role: string) {
  adminState.current = { role, permissions: [] };
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <GiveawaysView />
    </QueryClientProvider>,
  );
}

describe("giveaway access", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    giveawayApi.fetchGiveawayHistory.mockResolvedValue({ rows: [], total: 0 });
  });

  it.each(["executive", "support"])(
    "shows giveaway history without creation controls to %s staff",
    async (role) => {
      renderAs(role);

      expect(screen.getByRole("heading", { name: "Giveaway history" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Create a giveaway" })).not.toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent(
        "Admins and the Super Admin can create or issue reward credits.",
      );
      await waitFor(() => {
        expect(giveawayApi.fetchGiveawayHistory).toHaveBeenCalledOnce();
      });
      expect(giveawayApi.searchGiveawayRecipients).not.toHaveBeenCalled();
      expect(giveawayApi.createGiveawayCampaign).not.toHaveBeenCalled();
    },
  );

  it.each(["admin", "superAdmin"])("shows creation controls to %s accounts", (role) => {
    renderAs(role);

    expect(screen.getByRole("heading", { name: "Create a giveaway" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Giveaway history" })).toBeInTheDocument();
  });

  it("keeps creation hidden from executives", () => {
    renderAs("executive");

    expect(screen.queryByRole("heading", { name: "Create a giveaway" })).not.toBeInTheDocument();
  });
});
