import { expect, test } from "../../fixtures";
import { APP_URL } from "../../environment";

// A17: the signed-in accountant reads the open client's real audit log, filters it,
// follows an entry link and downloads the same filtered rows.
test("A17 · the accountant filters and exports a client's history", async ({ page, context, kontix }) => {
  await kontix.signIn("accountant");
  await context.addCookies([{ name: "kontix-lang", value: "sq", url: APP_URL }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/audit-trail");
  await expect(page.getByRole("heading", { name: "Historia e ndryshimeve" })).toBeVisible();
  await page.getByLabel("Veprimi").selectOption("post");
  await page.getByRole("button", { name: "Filtro" }).click();
  const rows = page.getByRole("listitem").filter({ hasText: "Postoi regjistrimin" });
  await expect(rows.first()).toBeVisible();
  const entry = rows.first().getByRole("link");
  const description = await entry.innerText();
  const csvHref = await page.getByRole("link", { name: "Shkarko CSV" }).getAttribute("href");
  const csv = await context.request.get(csvHref!);
  expect(csv.ok()).toBe(true);
  expect(await csv.text()).toContain(description);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await entry.click();
  await expect(page.getByRole("heading", { name: "Regjistrimet" })).toBeVisible();
  await expect(page.getByText(description, { exact: true }).first()).toBeVisible();
});

