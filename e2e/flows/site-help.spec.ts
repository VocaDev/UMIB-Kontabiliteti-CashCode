import { expect, test } from "../fixtures";

// The help centre (#246): open without an account, searchable, in both languages, and linked from the app.
test("a visitor searches the guides and reads one on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/ndihme");
  await expect(page.getByRole("region", { name: "Për pronarët" }).getByRole("listitem")).toHaveCount(9);
  await expect(page.getByRole("region", { name: "Për kontabilistët" }).getByRole("listitem")).toHaveCount(4);

  // Without ë, as people type on a phone.
  await page.getByLabel("Kërkoni një udhëzim").fill("ekstraktin tarife");
  const guide = page.getByRole("main").getByRole("link", { name: /Importoni ekstraktin e bankës/ });
  await expect(guide).toBeVisible();
  await expect(page.getByRole("region", { name: "Për kontabilistët" })).toBeHidden();
  await guide.click();

  await expect(page).toHaveURL("/ndihme/banka");
  await expect(page.getByRole("heading", { name: "Çfarë duhet të keni përpara" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Nëse nuk funksionon" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Hapat" }).getByText("Lexo skedarin", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("a guide follows the language, and a wrong word says so", async ({ page }) => {
  await page.goto("/ndihme/miratoni-draftet");
  await page.getByRole("banner").getByRole("button", { name: "EN" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Approve your clients’ drafts");
  await expect(page.getByText("Approve all the safe ones", { exact: true })).toBeVisible();
  await page.goto("/ndihme");
  await page.getByLabel("Search the guides").fill("zzz");
  await expect(page.getByText("No guide matches. Try another word.")).toBeVisible();
});

test("the app's help link opens the guide of the page", async ({ page, kontix }) => {
  await kontix.signIn("companyAdmin");
  await page.goto("/business-bank");
  const help = page.getByRole("link", { name: "Ndihmë", exact: true });
  await expect(help).toHaveAttribute("href", "/ndihme/banka");
  const opened = page.context().waitForEvent("page");
  await help.click();
  await expect((await opened).getByRole("heading", { level: 1 })).toHaveText("Importoni ekstraktin e bankës");
});
