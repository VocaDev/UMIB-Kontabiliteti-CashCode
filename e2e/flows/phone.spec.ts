import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures";

// The 390 px findings from the 6 December test (#224, F15).
test.use({ viewport: { width: 390, height: 844 } });

async function expectNoSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
}

test("the company name and the month are readable, and the top bar buttons are 40 px", async ({ page, kontix }) => {
  await kontix.signIn("companyAdmin");
  const name = page.locator(".shell-context-row .shell-context-name");
  await expect(name).toBeVisible();
  expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  // The month is read without opening the picker, and fits next to the name.
  const month = page.locator(".shell-period b");
  await expect(month).toBeVisible();
  const place = await month.boundingBox();
  expect(place!.width).toBeGreaterThan(40);
  expect(place!.x + place!.width).toBeLessThanOrEqual(390);
  for (const button of await page.locator(".shell-top .shell-tool:visible, .shell-menu-button").all()) {
    const box = await button.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(40);
    expect(box?.width).toBeGreaterThanOrEqual(40);
  }
  await expectNoSidewaysScroll(page);
});

test("the mode switch is absent for a non-platform user", async ({ page, kontix }) => {
  await kontix.signIn("companyAdmin");
  await page.goto("/business-documents");
  const pill = page.locator(".shell-mode-switch");
  await expect(pill).toHaveCount(0);
});

test("the CEO's invoice sort select fits the screen", async ({ page, kontix }) => {
  await kontix.signIn("owner");
  await page.goto("/invoices");
  const sort = page.locator("select[name=sort]");
  await expect(sort).toBeVisible();
  const box = await sort.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  expect(box!.height).toBeGreaterThanOrEqual(40);
  expect(await sort.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expectNoSidewaysScroll(page);
});
