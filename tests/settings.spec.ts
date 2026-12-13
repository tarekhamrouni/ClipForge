import { test, expect } from "@playwright/test";
test("account settings and billing on desktop and mobile", async ({ page }, info) => {
  test.setTimeout(35000);
  let paid = false,
    ending = false;
  const user = {
    id: "fixture",
    email: "member@example.test",
    user_metadata: { display_name: "Alex Morgan" },
    app_metadata: {},
    aud: "authenticated",
  };
  await page.route("**/auth/v1/**", async (route) => {
    const req = route.request();
    if (req.method() === "PUT") {
      Object.assign(user.user_metadata, req.postDataJSON().data);
      return route.fulfill({ json: user });
    }
    return route.fulfill({
      json: {
        user,
        access_token: "fixture",
        refresh_token: "fixture",
        expires_in: 3600,
        token_type: "bearer",
      },
    });
  });
  await page.route("**/api/billing?*", async (route) => {
    const action = new URL(route.request().url()).searchParams.get("action");
    if (action === "status") return route.fulfill({ json: { premium: paid, manage: paid } });
    if (action === "details")
      return route.fulfill({
        json: {
          hasCustomer: paid,
          subscription: paid ? { status: "active", date: 1900000000, ending, canCancel: !ending } : null,
          invoices: paid
            ? [
                {
                  status: "paid",
                  number: "CF-0001",
                  date: 1800000000,
                  total: 1000,
                  currency: "usd",
                  url: "https://example.test/invoice",
                  pdf: "https://example.test/pdf",
                },
              ]
            : [],
        },
      });
    return route.fulfill({ status: 503, json: { error: "Test portal response" } });
  });
  await page.goto("/");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).last().click();
  await click("Log in");
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("example-only");
  await click("Log in");
  await expect(page.getByText("ClipForge Free", { exact: true })).toBeVisible();
  await expect(page.getByText(/Your invoices will appear/)).toBeVisible();
  await click("Account");
  await page.getByLabel("Display name").fill("Alex");
  await click("Save changes");
  await expect(page.getByText("Profile saved.")).toBeVisible();
  await page.getByLabel("New password").fill("example-only");
  await page.getByLabel("Confirm password").fill("different");
  await click("Update password");
  await expect(page.getByText("Passwords must match.")).toBeVisible();
  await page.getByLabel("Confirm password").fill("example-only");
  await click("Update password");
  await expect(page.getByText("Password updated.")).toBeVisible();
  paid = true;
  await click("View billing");
  await expect(page.getByText("CF-0001")).toBeVisible();
  await expect(page.getByText("$10.00", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Download PDF CF-0001")).toHaveAttribute("href", "https://example.test/pdf");
  await page.screenshot({ path: info.outputPath("billing.png") });
  await page.setViewportSize({ width: 375, height: 812 });
  const settings = page.getByRole("dialog");
  await settings.getByRole("button", { name: "Change theme" }).click();
  await settings.getByRole("button", { name: "Dark", exact: true }).click();
  await expect(settings).toHaveCSS("color-scheme", "dark");
  await expect(page.getByRole("button", { name: "Cancel plan" })).toBeVisible();
  expect(await page.locator(".cf-settings").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("mobile.png") });
  for (const [label, action] of [
    ["Update payment method", "payment"],
    ["Manage subscription", "portal"],
  ]) {
    const request = page.waitForRequest("**/api/billing?action=" + action);
    await click(label);
    await request;
  }
  const pending = page.waitForRequest("**/api/billing?action=cancel");
  await click("Cancel plan");
  await pending;
  await expect(page.getByText(/We couldn’t reach billing/).first()).toBeVisible();
  await expect(page.getByText("Test portal response")).toHaveCount(0);
  ending = true;
  await click("Refresh");
  await expect(page.getByText(/^Ends /)).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel plan" })).toHaveCount(0);
  await click("Back to ClipForge");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const tab of ["Account", "Billing"]) {
    await page.locator(".home .accountButton").click();
    await page.getByRole("dialog").getByRole("button", { name: tab, exact: true }).click();
    await page.getByRole("dialog").getByRole("link", { name: "ClipForge home" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL("/");
  }
});
