import { expect, test } from "../fixtures";

for (const width of [390, 1440]) {
  test("one click posts the entry after editing the last amount at " + width, async ({ page, kontix }) => {
    await page.setViewportSize({ width, height: 900 });
    await kontix.signUp("E2E Entry " + width);
    await kontix.createCompany({ name: "E2E Entry " + width, nui: width === 390 ? "811000391" : "811000392", vatRegistered: false });
    await page.goto("/journal/new");
    const description = "E2E post " + width;
    await page.getByLabel("Përshkrimi", { exact: true }).fill(description);
    await page.getByLabel("Rreshti 1: Llogaria").selectOption({ label: "2650 Arka" });
    await page.getByLabel("Debi", { exact: true }).first().fill("1000,00");
    await page.getByLabel("Rreshti 2: Llogaria").selectOption({ label: "7010 Shitja e produkteve" });
    await page.getByLabel("Kredi", { exact: true }).nth(1).fill("1000,00");
    // No Tab or manual blur before the click.
    await page.getByRole("button", { name: "Posto regjistrimin" }).click();
    await expect(page).toHaveURL(/\/journal$/);
    await expect(page.getByText(description, { exact: true }).first()).toBeVisible();
  });
}
