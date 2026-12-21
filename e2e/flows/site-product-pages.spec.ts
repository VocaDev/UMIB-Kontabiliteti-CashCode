import { expect, test } from "../fixtures";

// The product pages (#248): linked, readable on a phone, and each opens sign-up with its account type chosen.
const PAGES = ["/per-kontabiliste", "/per-biznese", "/cmimet"];
const MODES = [["business", "Kam biznes", "E mbaj vetë biznesin tim"], ["accountant", "Jam kontabilist", "Jam kontabilist"]] as const;

for (const path of PAGES) {
  test(`${path} fits a phone and preselects both sign-up modes`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [mode, button, chosen] of MODES) {
      await page.goto(path);
      await expect(page.locator("main h1")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      await page.getByRole("main").getByRole("link", { name: button, exact: true }).click();
      await expect(page).toHaveURL(`/regjistrohu?mode=${mode}`);
      await expect(page.locator('form input[type="hidden"][name="accountType"]')).toHaveValue(mode);
      await expect(page.getByText(chosen, { exact: true })).toBeVisible();
    }
  });
}

test("the opening button of each audience page carries its account type", async ({ page }) => {
  for (const [path, mode] of [["/per-kontabiliste", "accountant"], ["/per-biznese", "business"]] as const) {
    await page.goto(path);
    await page.getByRole("main").getByRole("link", { name: "Krijoni llogari", exact: true }).click();
    await expect(page.locator('form input[type="hidden"][name="accountType"]')).toHaveValue(mode);
  }
});

test("the header and the footer link the product pages and the help", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  for (const path of [...PAGES, "/ndihme"]) {
    await expect(page.locator(`header nav a[href="${path}"]:visible`)).toHaveCount(1);
    await expect(page.locator(`footer nav a[href="${path}"]`)).toBeVisible();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("header summary").click();
  for (const path of [...PAGES, "/ndihme"]) await expect(page.locator(`header details nav a[href="${path}"]`)).toBeVisible();
});

test("the pricing page is free, without a request by mail, and follows the language", async ({ page }) => {
  await page.goto("/cmimet");
  await expect(page.locator("main h1")).toHaveText("Një plan. Falas gjatë betës.");
  await page.getByRole("banner").getByRole("button", { name: "EN" }).click();
  await expect(page.locator("main h1")).toHaveText("One plan. Free during the beta.");
});
