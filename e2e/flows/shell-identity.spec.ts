import { expect, test } from "../fixtures";

test("business and CEO have their real identity and own menus at desktop and phone widths", async ({ page, kontix, context }) => {
  await kontix.signIn("companyAdmin");
  await page.goto("/business-summary");
  await expect(page.locator(".shell-me-name")).toHaveText("E2E companyAdmin");
  await expect(page.locator(".shell-mode-switch")).toHaveCount(0);
  await expect(page.locator(".shell-context")).not.toHaveAttribute("aria-haspopup", "listbox");
  await expect(page.getByText("Pamja e kontabilistit", { exact: true })).toHaveCount(0);
  await page.goto("/periods");
  await expect(page).toHaveURL(/\/month$/);
  await page.goto("/business-bank/new");
  await expect(page).toHaveURL(/\/business-bank\/import$/);
  await context.clearCookies();
  await kontix.signIn("owner");
  await page.goto("/summary");
  await expect(page.locator(".shell-me-name")).toHaveText("E2E owner");
  await expect(page.locator(".shell-mode-switch")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Hap menynë" }).click();
  await expect(page.locator(".shell-me-name")).toHaveText("E2E owner");
  await expect(page.locator("#sidebar").getByRole("link", { name: "Regjistrimet", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

