import { expect, type Page } from "@playwright/test";

export async function enterEditor(page: Page, signup = false, paid = false) {
  const user = { id: "editor", email: "editor@example.test", user_metadata: {}, app_metadata: {}, aud: "authenticated" };
  await page.route("**/auth/v1/**", (route) => route.fulfill({
    json: { user, access_token: "fixture", refresh_token: "fixture", expires_in: 3600, token_type: "bearer" },
  }));
  await page.route("**/api/billing?*", (route) => route.fulfill({ json: { premium: paid, manage: paid } }));
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("No payment required");
  await expect(page.getByLabel("Project name")).toHaveCount(0);
  if (!signup) await dialog.getByText("Back to login").click();
  await dialog.getByLabel("Email address").fill(user.email);
  await dialog.getByLabel("Password", { exact: true }).fill("fixture-only");
  await dialog.getByRole("button", { name: signup ? "Create account" : "Log in", exact: true }).click();
  await expect(dialog).toHaveCount(0);
}
