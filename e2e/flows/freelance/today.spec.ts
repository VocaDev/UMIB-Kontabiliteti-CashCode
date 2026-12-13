import { APP_URL } from "../../environment";
import { expect, test } from "../../fixtures";

test("Today shows the selected real client's books on mobile", async ({ page, context, kontix }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await kontix.signIn("companyAdmin");
  await context.addCookies([
    { name: "kontix-lang", value: "sq", url: APP_URL },
    { name: "kontix-mode", value: "firm", url: APP_URL },
  ]);
  await page.goto("/clients");

  const client = page.getByRole("listitem").filter({ hasText: "300123456" });
  await expect(client).toHaveCount(1);
  await client.getByRole("button", { name: "Hap librat" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole("heading", { name: "Gjendjet aktuale" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Regjistrimet e fundit" })).toBeVisible();
  await expect(page.getByText(/Të dhëna (demo|shembull)/)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
