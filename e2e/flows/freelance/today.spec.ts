import { APP_URL } from "../../environment";
import { expect, test } from "../../fixtures";

test("Today shows real client books on mobile", async ({ page, context, kontix }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await kontix.signIn("companyAdmin");
  await context.addCookies([
    { name: "kontix-lang", value: "sq", url: APP_URL },
    { name: "kontix-mode", value: "firm", url: APP_URL },
  ]);
  await page.goto("/today");

  await expect(page.getByRole("banner")).toContainText("Arberia Tech Sh.p.k.");
  const recent = page.getByRole("region", { name: "Regjistrimet e fundit" });
  await expect(recent.getByText(/ · [0-9]{2}\.[0-9]{2}\.[0-9]{4}$/).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Gjendjet aktuale" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Regjistrimet e fundit" })).toBeVisible();
  await expect(page.getByText(/Të dhëna (demo|shembull)/)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
