import { expect, test } from "../fixtures";

test("Z report posts balanced cash, card, net and VAT once", async ({ page, kontix }) => {
  await kontix.signUp("E2E Raporti Z");
  await kontix.createCompany({ name: "E2E Raporti Z SH.P.K.", nui: "811000220", vatRegistered: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/daily-till");
  for (const [label, value] of [["Para të gatshme sipas raportit","118"],["Kartela sipas raportit","54"],["Shitje bruto me TVSH standarde","118"],["Shitje bruto me TVSH të reduktuar","54"]]) {
    await page.getByLabel(label, { exact: true }).fill(value);
    await page.getByLabel(label, { exact: true }).press("Tab");
  }
  await expect(page.getByRole("heading", { name: "Pamja e regjistrimit" })).toBeVisible();
  await page.getByRole("button", { name: "Regjistro raportin Z" }).click();
  await expect(page.getByText("Raporti Z u regjistrua.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Raporti Z është regjistruar tashmë për këtë ditë.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Regjistro raportin Z" })).toBeDisabled();
  await page.goto("/journal");
  await expect(page.getByRole("listitem").filter({ hasText: "Raporti Z ·" })).toHaveCount(1);
});

