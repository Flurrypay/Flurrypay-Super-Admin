import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GiveawaysView } from "@/features/giveaways/giveaways-view";

const adminState = vi.hoisted(() => ({ current: { role: "admin", permissions: [] as string[] } }));
const giveawayApi = vi.hoisted(() => ({
  createGiveawayCampaign: vi.fn(),
  fetchGiveawayHistory: vi.fn(),
  lookupGiveawayRecipients: vi.fn(),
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

describe("giveaway recipients", () => {
  const ada = {
    userId: "1",
    firstName: "Ada",
    lastName: "Okafor",
    email: "ada@example.com",
    userName: "ada",
  };
  const obi = {
    userId: "2",
    firstName: "Obi",
    lastName: "K",
    email: "obi@example.com",
    userName: "obi",
  };
  beforeEach(() => {
    vi.clearAllMocks();
    giveawayApi.fetchGiveawayHistory.mockResolvedValue({ rows: [], total: 0 });
    giveawayApi.searchGiveawayRecipients.mockResolvedValue([ada, obi]);
    giveawayApi.lookupGiveawayRecipients.mockResolvedValue({ data: [ada, obi], ineligible: [] });
  });
  it("debounces the current search and verifies earlier entries independently", async () => {
    renderAs("admin");
    const input = screen.getByLabelText("Find customers");
    fireEvent.change(input, { target: { value: "ad" } });
    fireEvent.change(input, { target: { value: "ada," } });
    fireEvent.change(input, { target: { value: "obi@ex" } });
    expect(await screen.findByText(/1 verified · 0 duplicates/)).toBeVisible();
    expect(giveawayApi.searchGiveawayRecipients).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(giveawayApi.lookupGiveawayRecipients).toHaveBeenCalledWith(
        "obi@ex",
        expect.anything(),
      );
    });
    expect(input).toHaveValue("obi@ex");
  });
  it("shows the exact identity and selects only the highlighted customer", async () => {
    renderAs("admin");
    const input = screen.getByRole("combobox", { name: "Find customers" });
    fireEvent.change(input, { target: { value: "@ADA" } });
    const choice = await screen.findByRole("option", { name: /Ada Okafor/ });
    expect(choice).toHaveTextContent("Exact match");
    expect(choice).toHaveTextContent("ada@example.com");
    expect(choice).toHaveTextContent("@ada");
    Object.defineProperty(choice, "scrollIntoView", { value: vi.fn() });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", choice.id);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByRole("button", { name: /Remove Ada Okafor/ })).toBeVisible();
    expect(input).toHaveValue("");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("lets an admin remove a pending entry without losing other matches", async () => {
    renderAs("admin");
    fireEvent.change(screen.getByLabelText("Find customers"), {
      target: { value: "ada,missing," },
    });
    expect(await screen.findByText(/1 verified · 0 duplicates · 1 unresolved/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Discard @missing" }));
    expect(await screen.findByText(/1 verified · 0 duplicates · 0 unresolved/)).toBeVisible();
  });
  it("verifies the final pasted item and deduplicates by customer ID", async () => {
    renderAs("admin");
    fireEvent.paste(screen.getByLabelText("Find customers"), {
      clipboardData: { getData: () => "@Ada, ada@example.com,obi,unknown" },
    });
    expect(await screen.findByText(/2 verified · 1 duplicates · 1 unresolved/)).toBeVisible();
    expect(screen.getByText(/Duplicate entries skipped: ada@example.com/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Add 2 verified/ }));
    expect(screen.getByText("Selected customers (2/100)")).toBeVisible();
    expect(giveawayApi.createGiveawayCampaign).not.toHaveBeenCalled();
  });
  it("checks both fields of a dropped CSV row against one account", async () => {
    renderAs("superAdmin");
    fireEvent.drop(screen.getByText(/Drop a CSV/), {
      dataTransfer: {
        files: [
          {
            name: "winners.csv",
            size: 90,
            text: () =>
              Promise.resolve('Username,Email\r\n"ada",ADA@example.com\r\nobi,ada@example.com'),
          },
        ],
      },
    });
    expect(await screen.findByText(/1 verified · 0 duplicates · 1 unresolved/)).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("ada@example.com / obi");
  });

  it("explains when a matching account exists but is ineligible for a giveaway", async () => {
    giveawayApi.lookupGiveawayRecipients.mockResolvedValue({
      data: [],
      ineligible: [
        {
          userId: "9",
          firstName: "Sam",
          lastName: "Lus",
          userName: "samlus",
          email: "samlus@example.com",
          reasons: ["Has active locked giveaway"],
        },
      ],
    });
    renderAs("admin");
    fireEvent.change(screen.getByRole("combobox", { name: "Find customers" }), {
      target: { value: "saml" },
    });
    expect(await screen.findByText("No eligible customers found.")).toBeVisible();
    expect(
      screen.getByText("Matching account(s) exist, but are not eligible for a giveaway:"),
    ).toBeVisible();
    expect(screen.getByText("@samlus")).toBeVisible();
    expect(screen.getByText("Has active locked giveaway")).toBeVisible();
  });

  it("sorts unresolved entries to the top with red borders and lets admins remove or trim them", async () => {
    renderAs("admin");
    fireEvent.paste(screen.getByLabelText("Find customers"), {
      clipboardData: { getData: () => "@ada, ada@example.com, @obi, @missing_user, @obi" },
    });
    expect(await screen.findByText(/2 verified · 1 duplicates · 1 unresolved/)).toBeVisible();

    const chips = screen.getAllByRole("button", { name: /^Discard / });
    expect(chips[0]).toHaveAttribute("aria-label", "Discard @missing_user");
    expect(chips[0]).toHaveClass("rounded-full", "border-destructive");
    expect(chips[1]).toHaveAttribute("aria-label", "Discard ada@example.com");

    fireEvent.click(screen.getByRole("button", { name: "Remove missing (1)" }));
    expect(await screen.findByText(/2 verified · 1 duplicates · 0 unresolved/)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Trim duplicates (1)" }));
    expect(await screen.findByText(/2 verified · 0 duplicates · 0 unresolved/)).toBeVisible();
  });
});
