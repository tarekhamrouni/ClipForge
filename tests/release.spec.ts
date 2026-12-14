import { enterEditor } from "./editorAccount";
import { test, expect } from "@playwright/test";
test("logo returns home from the footer, editor, projects and information pages", async ({ page }) => {
  const logo = page.getByRole("link", { name: "CutFlint home", exact: true });
  const home = async () => {
    await expect(page).toHaveURL("/");
    await expect(page.getByText("Try sample project")).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  };
  await page.goto("/#FAQ");
  await logo.last().click();
  await home();
  await logo.first().press("Enter");
  await home();
  await page.getByText("Try sample project").click();
  await enterEditor(page, true);
  await page.getByLabel("Project name").fill("Logo navigation test");
  await logo.click();
  await home();
  await page.reload();
  await home();
  await page.getByRole("button", { name: "My projects" }).click();
  await expect(page.getByText("Logo navigation test")).toBeVisible();
  await logo.click();
  await home();
  for (const path of ["support", "privacy", "terms", "refunds"]) {
    await page.goto("/" + path);
    await logo.click();
    await home();
  }
});
test("home keeps service details in Privacy and footer links usable on phones and desktops", async ({ page }, info) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await expect(page.locator(".home")).not.toContainText(/Supabase|Stripe|Whisper|Private by design/i);
  await expect(footer.locator(".policyLinks a")).toHaveCount(4);
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await footer.scrollIntoViewIfNeeded();
    await expect(footer).toBeInViewport();
    expect(await footer.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath("footer-" + width + ".png") });
  }
  await footer.getByText("Privacy Policy").click();
  await expect(page.locator("article")).toContainText("Supabase");
  await expect(page.locator("article")).toContainText("Stripe");
});
test("support, policies, contact and navigation fit desktop and phone", async ({ page }, info) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Support", exact: true }).last().click();
  await page.getByLabel("Support topic").selectOption("Refund or withdrawal");
  await expect(page.getByText("Compose email")).toHaveAttribute(
    "href",
    /^mailto:tarek\.hamrouni@outlook\.com\?subject=CutFlint.*Refund/,
  );
  await page.screenshot({ path: info.outputPath("support.png") });
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["support", "privacy", "terms", "refunds"]) {
      await page.goto("/" + path);
      await expect(page.locator("h1")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  }
});
test("password reset sends the correct redirect and handles expired links", async ({ page }) => {
  await page.route("**/auth/v1/recover**", (route) => route.fulfill({ json: {} }));
  await page.goto("/support");
  await page.getByText("How do I reset my password?").click();
  await page.getByText("Request a reset link").click();
  await page.getByLabel("Email address").fill("example@example.test");
  const sent = page.waitForRequest("**/auth/v1/recover**");
  await page.getByText("Send reset link").click();
  const req = await sent;
  expect(new URL(req.url()).searchParams.get("redirect_to")).toBe(new URL(page.url()).origin + "/");
  expect(req.postDataJSON().email).toBe("example@example.test");
  await expect(page.getByText(/check your inbox/)).toBeVisible();
  await page.goto("/?from=email#error=access_denied&error_code=otp_expired");
  await expect(page.getByText(/invalid or has expired/)).toBeVisible();
});
test("deleting an account requires confirmation and signs out after success", async ({ page }) => {
  const user = {
    id: "fixture",
    email: "user@example.test",
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
  };
  let attempts = 0;
  await page.route("**/auth/v1/**", (route) =>
    route.fulfill({
      json: {
        user,
        access_token: "fixture",
        refresh_token: "fixture",
        expires_in: 3600,
        token_type: "bearer",
      },
    }),
  );
  await page.route("**/api/billing?*", (route) => route.fulfill({ json: { premium: false, manage: false } }));
  await page.route("**/api/account", (route) => {
    attempts++;
    expect(route.request().method()).toBe("DELETE");
    expect(route.request().headers()["x-clipforge-confirm"]).toBe("DELETE");
    expect(route.request().postData()).toBeNull();
    return route.fulfill({ json: { deleted: true } });
  });
  await page.goto("/?settings=account");
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("example-only");
  await page.getByRole("dialog").getByRole("button", { name: "Log in" }).click();
  await page.getByRole("button", { name: "Delete account", exact: true }).click();
  await page.getByLabel("Current password").fill("example-only");
  await page.getByLabel("Type DELETE to confirm").fill("not yet");
  await page.getByText("Permanently delete account").click();
  expect(attempts).toBe(0);
  await page.getByLabel("Type DELETE to confirm").fill("DELETE");
  await page.getByText("Permanently delete account").click();
  await expect(page.getByText(/Account deleted/)).toBeVisible();
  expect(attempts).toBe(1);
});

test("recovery callback accepts matching passwords and returns to settings", async ({ page }) => {
  const user = {
    id: "fixture",
    email: "member@example.test",
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
  };
  let changed = 0;
  await page.route("**/auth/v1/**", (route) => {
    if (route.request().method() === "PUT") {
      changed++;
      expect(route.request().postDataJSON().password).toBe("new-fixture");
    }
    return route.fulfill({ json: user });
  });
  await page.route("**/api/billing?*", (route) => route.fulfill({ json: { premium: false, manage: false } }));
  await page.goto(
    "/#access_token=fixture&token_type=bearer&expires_in=3600&refresh_token=fixture&type=recovery",
  );
  await expect(page.getByText("Choose a new password")).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill("new-fixture");
  await page.getByLabel("Confirm password").fill("wrong-fixture");
  await page.getByText("Save password").click();
  await expect(page.getByText("Passwords must match.")).toBeVisible();
  expect(changed).toBe(0);
  await page.getByLabel("Confirm password").fill("new-fixture");
  await page.getByText("Save password").click();
  await expect(page.getByText("Password updated.")).toBeVisible();
  expect(changed).toBe(1);
});
