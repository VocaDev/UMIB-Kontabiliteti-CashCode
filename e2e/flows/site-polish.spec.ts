import { expect, test } from "@playwright/test";

test("maintenance page is public and fits mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/maintenance");
  await expect(page.getByRole("heading", { name: "Kthehemi së shpejti" })).toBeVisible();
  expect(await page.locator("html").evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(390);
});

test("contact page exposes support email and a prefilled demo request", async ({ page }) => {
  await page.goto("/kontakt");
  await expect(page.getByRole("heading", { name: "Kontakti me Kontix" })).toBeVisible();
  await expect(page.getByRole("link", { name: "[email]" })).toHaveAttribute("href", "mailto:[email]");
  const demo = await page.getByRole("link", { name: "Kërko demo" }).getAttribute("href");
  expect(demo).toMatch(/^mailto:\[email\]\?subject=Kontix%3A%20k%C3%ABrkes%C3%AB%20p%C3%ABr%20demo&body=/);
  expect(demo).toContain("Emri%3A");
});

test("home page share metadata uses the brand mark, not a demo screenshot", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/share\/sq\/site\.meta\.title\.png$/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /Kontix/);
});
