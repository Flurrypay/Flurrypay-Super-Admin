import { expect, test } from "@playwright/test";

import { json, mockApi, signIn, SUPER_ADMIN, TEST_USERS } from "./mock-api";

test.describe("operations", () => {
  test("bulk suspend runs one audited call per customer and skips those already suspended", async ({
    page,
  }) => {
    const calls: { path: string; body: unknown }[] = [];
    await mockApi(page, SUPER_ADMIN, {
      // One code is exchanged for a grant that covers the whole run.
      "POST /flurrypay-website-admin/security/step-up": (route) =>
        json(route, 200, { grant: "test-grant", expiresAt: "2030-01-01T00:00:00.000Z" }),
      "POST /user/suspendUser/usr-0001": (route, url, body) => {
        calls.push({ path: url.pathname, body });
        return json(route, 200, { message: "User suspended" });
      },
    });
    await signIn(page, SUPER_ADMIN, "/users");

    await page.getByLabel("Select row usr-0001").check();
    await page.getByLabel("Select row usr-0002").check();
    await page.getByRole("button", { name: "Bulk actions" }).click();
    await page.getByRole("menuitem", { name: "Suspend transacting" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("1 already in that state will be skipped")).toBeVisible();
    await dialog.getByLabel("Reason").fill("Chargeback investigation in progress");
    await dialog.getByLabel("Authenticator code").fill("123456");
    await dialog.getByRole("button", { name: "Suspend transacting (1)" }).click();

    await expect(dialog.getByText("Finished: 1 of 1 processed.")).toBeVisible();
    await expect(dialog.getByText("Already in that state")).toBeVisible();
    expect(calls).toEqual([
      {
        path: "/user/suspendUser/usr-0001",
        body: { reason: "Chargeback investigation in progress" },
      },
    ]);
  });

  test("refunding a stranded transfer requires a note and an authenticator code", async ({
    page,
  }) => {
    let returned = false;
    let sent: unknown = null;
    await mockApi(page, SUPER_ADMIN, {
      "GET /flurrypay-website-admin-stranded/TEST-STRANDED-0001/check-status": (route) =>
        json(route, 200, {
          data: {
            reference: "TEST-STRANDED-0001",
            provider: "falconpay",
            status: "PROCESSING",
            reversedAt: null,
            merchantTxRef: "TXN_TRANSFER_1797518014734_demo12345",
            providerStatus: returned ? "FAILED" : "NOT_FOUND",
            wallet: { debit: 20000, credited: 0, refund: "NONE", hasNonFeeCredit: false },
            lookupState: returned ? "MATCHED" : "EMPTY",
            providerMessage: returned ? "Recipient bank unavailable" : null,
            providerStatusCode: returned ? "TEST-91" : null,
            settlementDebited: returned ? false : null,
            canRefund: returned,
          },
        }),
      "POST /flurrypay-website-admin-stranded/TEST-STRANDED-0001/refund": (route, _url, body) => {
        sent = body;
        return json(route, 200, { success: true, message: "₦20,000 returned to the customer." });
      },
    });
    await signIn(page, SUPER_ADMIN, "/operations/stranded");

    await expect(page.getByText("TEST-STRANDED-0001")).toBeVisible();
    await page.getByRole("button", { name: "Resolve" }).click();
    await page.getByRole("menuitem", { name: "Refund to customer" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("processing", { exact: true })).toBeVisible();
    await expect(dialog.getByText("Refund requires verification")).toBeVisible();
    await expect(
      dialog.getByText("No failure response was saved for this transfer."),
    ).toBeVisible();
    await expect(dialog.getByText(/FalconPay returned no matching transfer/)).toBeVisible();
    await expect(dialog.getByText("Not found on FalconPay")).toBeVisible();
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await expect.poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    }
    const refund = dialog.getByRole("button", { name: "Refund to Customer Wallet" });
    await expect(refund).toBeDisabled();
    await expect(dialog.getByRole("button", { name: "Mark Delivered" })).toBeDisabled();
    expect(sent).toBeNull();

    returned = true;
    await dialog.getByRole("button", { name: "Recheck" }).click();
    await expect(dialog.getByText("Bank transfer failed")).toBeVisible();
    await expect(dialog.getByText("Recipient bank unavailable")).toBeVisible();
    await expect(dialog.getByText(/Provider code · TEST-91/)).toBeVisible();
    await expect(dialog.getByText(/No linked credit recorded/)).toBeVisible();
    await refund.click();
    const confirm = dialog.getByRole("button", { name: "Refund Amount & Fee" });
    const reason = dialog.getByLabel("Reason for refund");
    await reason.fill("Too short");
    await confirm.click();
    await expect(dialog.getByText("Give a reason of at least 10 characters")).toBeVisible();
    expect(sent).toBeNull();

    await reason.fill("Provider dashboard shows the payout was never sent");
    await confirm.click();
    await expect(dialog.getByText("Enter the 6-digit code")).toBeVisible();
    expect(sent).toBeNull();
    await dialog.getByLabel("Authenticator code").fill("123456");
    await confirm.click();

    await expect(page.getByText("₦20,000 returned to the customer.")).toBeVisible();
    expect(sent).toEqual({
      note: "Provider dashboard shows the payout was never sent",
      twoFACode: "123456",
    });
  });

  for (const reviewer of [
    SUPER_ADMIN,
    {
      id: "adm-refunds",
      role: "admin" as const,
      permissions: ["transactions.view", "transactions.reverse", "support.reply"],
    },
    {
      id: "exec-refunds",
      role: "executive" as const,
      permissions: ["transactions.view"],
    },
  ]) {
    test(`manual refund shows FalconPay response and refunds without support case ID for ${reviewer.role}`, async ({
      page,
    }) => {
      let sent: unknown = null;
      await mockApi(page, reviewer, {
        "GET /flurrypay-website-admin-stranded/TEST-STRANDED-0001/check-status": (route) =>
          json(route, 200, {
            data: {
              reference: "TEST-STRANDED-0001",
              provider: "falconpay",
              status: "PROCESSING",
              reversedAt: null,
              providerStatus: "NOT_FOUND",
              lookupState: "EMPTY",
              recordedFailureMessage: "Insufficient wallet balance on provider",
              recordedHttpStatus: 422,
              canRefund: false,
              canReviewTrace: true,
              settlementDebited: null,
              wallet: { debit: 20000, credited: 0, refund: "NONE", hasNonFeeCredit: false },
            },
          }),
        "POST /flurrypay-website-admin-stranded/TEST-STRANDED-0001/trace-refund": (
          route,
          _url,
          body,
        ) => {
          sent = body;
          return json(route, 200, { message: "Manual refund recorded" });
        },
      });
      await signIn(page, reviewer, "/operations/stranded");
      await page.getByRole("button", { name: "Resolve" }).click();
      await page.getByRole("menuitem", { name: "Refund to customer" }).click();
      const dialog = page.getByRole("dialog");

      await expect(dialog.getByText("Insufficient wallet balance on provider")).toBeVisible();
      await expect(dialog.getByLabel("FalconPay support case ID")).toHaveCount(0);
      await dialog.getByRole("button", { name: "Refund to Customer Wallet" }).click();
      await dialog.getByLabel("Reason for refund").fill("Provider confirmed nonpayment");
      await dialog.getByLabel("Authenticator code").fill("123456");
      await dialog.getByRole("checkbox").click();
      await dialog.getByText("Refund Amount & Fee").click();
      await expect(page.getByText("Manual refund recorded")).toBeVisible();
      expect(sent).toEqual({
        amount: 20000,
        confirmedUnpaid: true,
        note: "Provider confirmed nonpayment",
        twoFACode: "123456",
      });
    });
  }
  test("verified pre-dispatch failure allows refund review only", async ({ page }) => {
    await mockApi(page, SUPER_ADMIN, {
      "GET /flurrypay-website-admin-stranded/TEST-STRANDED-0001/check-status": (route) =>
        json(route, 200, {
          data: {
            reference: "TEST-STRANDED-0001",
            provider: "falconpay",
            status: "PENDING",
            reversedAt: null,
            providerStatus: "NOT_FOUND",
            lookupState: "NOT_SENT",
            canRefund: true,
            settlementDebited: null,
            wallet: { debit: 20000, credited: 0, refund: "NONE", hasNonFeeCredit: false },
          },
        }),
    });
    await signIn(page, SUPER_ADMIN, "/operations/stranded");
    await page.getByRole("button", { name: "Resolve" }).click();
    await page.getByRole("menuitem", { name: "Refund to customer" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Transfer stopped before submission")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Refund to Customer Wallet" })).toBeEnabled();
    await expect(dialog.getByRole("button", { name: "Mark Delivered" })).toBeDisabled();
  });

  test("exporting all filtered customers walks the list endpoint with the filters applied", async ({
    page,
  }) => {
    const requests: { page: string | null; limit: string | null; status: string | null }[] = [];
    await mockApi(page, SUPER_ADMIN, {
      "GET /flurrypay-website-admin/users/search": (route, url) => {
        requests.push({
          page: url.searchParams.get("page"),
          limit: url.searchParams.get("limit"),
          status: url.searchParams.get("status"),
        });
        return json(route, 200, {
          data: TEST_USERS,
          pagination: { total: TEST_USERS.length, page: 1, limit: 200, totalPages: 1 },
        });
      },
    });
    await signIn(page, SUPER_ADMIN, "/users?status=active");

    await page.getByRole("button", { name: "Export" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("radio", { name: /All filtered results/ }).check();
    const download = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Download CSV" }).click();
    expect((await download).suggestedFilename()).toMatch(/^flurrypay-users-.*\.csv$/);

    // The export page is requested at the endpoint's maximum limit, carrying the list filter.
    expect(requests.at(-1)).toMatchObject({ page: "1", limit: "200", status: "active" });
  });
});
