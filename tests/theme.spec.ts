import { enterEditor } from "./editorAccount";
import { expect, test } from "@playwright/test";

test("system theme follows the device, manual choice persists across pages and the editor", async ({
  page,
}, info) => {
  const choose = async (label: string) => {
    await page.getByRole("button", { name: "Change theme" }).click();
    await page.getByRole("button", { name: label, exact: true }).click();
  };
  const theme = async (name: string) => {
    const root = page.locator("html");
    await expect(root).toHaveCSS("color-scheme", name);
    await expect(root).toHaveCSS("background-color", name === "dark" ? "rgb(9, 9, 9)" : "rgb(255, 255, 255)");
    await expect(root).toHaveCSS("color", name === "dark" ? "rgb(250, 249, 247)" : "rgb(29, 25, 22)");
  };
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await theme("dark");
  await page.emulateMedia({ colorScheme: "light" });
  await theme("light");
  await expect(page.getByText("Try sample project")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(page.locator(".hero h1 span")).not.toHaveCSS("background-image", "none");
  await page.screenshot({ path: info.outputPath("light-home.png") });
  await choose("Dark");
  await theme("dark");
  await page.reload();
  await theme("dark");
  await page.screenshot({ path: info.outputPath("dark-home.png") });
  for (const width of [320, 375, 430, 700, 990, 1080, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const nav = page.locator(".home nav");
    expect
      .soft(await nav.evaluate((e) => e.scrollWidth - e.clientWidth), String(width))
      .toBeLessThanOrEqual(1);
  }
  await page.goto("/support");
  await theme("dark");
  await choose("Use system theme");
  await theme("light");
  await page.goto("/");
  await page.getByText("Try sample project").click();
  await enterEditor(page);
  await expect(page.locator(".strip").first()).toBeVisible();
  await page.screenshot({ path: info.outputPath("light-editor.png") });
  await choose("Dark");
  await theme("dark");
  await page.setViewportSize({ width: 375, height: 720 });
  await page.getByRole("button", { name: "Project options" }).click();
  await choose("Light");
  await theme("light");
  await page.emulateMedia({ colorScheme: "dark" });
  await theme("light");
  await choose("Use system theme");
  await theme("dark");
});
