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

test("SQ and EN share endpoints return 1200x630 PNG images", async ({ request }) => {
  for (const lang of ["sq", "en"]) {
    const response = await request.get(`/share/${lang}/site.meta.title.png`);
    expect(response.ok(), `${lang} OG image response`).toBeTruthy();
    expect(response.headers()["content-type"]).toMatch(/^image\/png(?:;|$)/i);

    const png = await response.body();
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  }
});

test("maintenance is noindex and contact/maintenance landmarks have tabindex -1", async ({ page }) => {
  await page.goto("/maintenance");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/i);
  await expect(page.locator("main#site-main")).toHaveAttribute("tabindex", "-1");

  await page.goto("/kontakt");
  await expect(page.locator("main#site-main")).toHaveAttribute("tabindex", "-1");
});

test("the public footer, sitemap and missing site pages work on mobile", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.goto("/kontakt/missing");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Nuk e gjetëm këtë faqe" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(page.locator('footer a[href="/kontakt"]')).toBeVisible();
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.ok()).toBeTruthy();
  const xml = await sitemap.text();
  for (const path of ["/", "/per-kontabiliste", "/per-biznese", "/cmimet", "/kontakt", "/privatesia", "/kushtet"]) {
    expect(xml).toContain("https://kontix.onrender.com" + path + "</loc>");
  }
});
