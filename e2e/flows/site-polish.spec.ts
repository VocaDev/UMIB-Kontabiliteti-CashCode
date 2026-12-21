import { expect, test } from "../fixtures";

// The website around the product pages (#249): share pictures, sitemap, 404, maintenance and the legal pages.
const PAGES = ["/", "/per-kontabiliste", "/per-biznese", "/cmimet", "/privatesia", "/kushtet", "/ndihme"];

test("every public page has a title, a share picture and no placeholder", async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page).toHaveTitle(/Kontix/);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/share\/sq\/site\.[\w.]+\.png$/);
    await expect(page.locator("main#site-main")).toHaveAttribute("tabindex", "-1");
    expect(await page.locator("body").innerText()).not.toMatch(/\[(?:email|\.\.\.)\]/);
    await expect(page.locator('a[href^="mailto:"], a[href="/kontakt"]')).toHaveCount(0);
  }
});

test("the share pictures are 1200 x 630 PNG files", async ({ request }) => {
  for (const lang of ["sq", "en"]) for (const card of ["site.meta.title", "site.help.meta.title"]) {
    const response = await request.get(`/share/${lang}/${card}.png`);
    expect(response.ok()).toBeTruthy();
    expect(response.headers()["content-type"]).toMatch(/^image\/png/);
    const png = await response.body();
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  }
  expect((await request.get("/share/sq/other.png")).status()).toBe(404);
});

test("the legal pages say who is behind Kontix and how to reach us", async ({ page }) => {
  for (const path of ["/privatesia", "/kushtet"]) {
    await page.goto(path);
    await expect(page.getByText(/Kontix është në beta të mbyllur si projekt studentor/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Faqja e projektit në GitHub" })).toBeVisible();
  }
});

test("the maintenance page and the 404 fit a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/maintenance");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/i);
  await expect(page.getByRole("heading", { name: "Kthehemi së shpejti" })).toBeVisible();

  for (const path of ["/cmimet/nuk-ekziston", "/ndihme/nuk-ekziston"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Nuk e gjetëm këtë faqe" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
});

test("the sitemap lists the public pages and the guides", async ({ request }) => {
  const xml = await (await request.get("/sitemap.xml")).text();
  for (const path of [...PAGES, "/ndihme/banka"]) expect(xml).toContain(`https://kontix.onrender.com${path}</loc>`);
  expect(xml).not.toContain("/kontakt");
});
