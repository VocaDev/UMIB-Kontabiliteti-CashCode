import { expect, test } from "@playwright/test";

const productPages = ["/per-kontabiliste", "/per-biznese", "/cmimet"];

for (const path of productPages) {
  test(`${path} fits a 390 px viewport`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    await expect(page.locator("main h1")).toBeVisible();
    const width = await page.locator("html").evaluate((element) => element.scrollWidth);
    expect(width).toBeLessThanOrEqual(390);
  });
}

test("the product pages are linked from the public header and footer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");

  for (const path of productPages) {
    await expect(page.locator(`header nav a[href="${path}"]:visible`)).toHaveCount(1);
    await expect(page.locator(`footer nav a[href="${path}"]`)).toBeVisible();
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("header summary").click();
  for (const path of productPages) {
    await expect(page.locator(`header details nav a[href="${path}"]`)).toBeVisible();
  }
});

for (const path of productPages) {
  test(`${path} preselects both sign-up modes`, async ({ page }) => {
    for (const mode of ["business", "accountant"]) {
      await page.goto(path);
      await page.locator(`main a[href="/regjistrohu?mode=${mode}"]`).click();
      await expect(page).toHaveURL(`/regjistrohu?mode=${mode}`);
      await expect(page.locator('form input[type="hidden"][name="accountType"]')).toHaveValue(mode);
    }
  });
}

test("the pricing page language switch changes its content", async ({ page }) => {
  await page.goto("/cmimet");
  await page.getByRole("banner").getByRole("button", { name: "EN" }).click();
  await expect(page.locator("main h1")).toHaveText("One plan. Closed beta.");
});

test("the pricing access link opens a prefilled support email", async ({ page }) => {
  await page.goto("/cmimet");
  const href = await page.getByRole("link", { name: "Kërko hyrje" }).getAttribute("href");
  expect(href).toMatch(/^mailto:\[email\]\?subject=/);
  expect(href).toContain("&body=");
});
