import { expect, test } from "../fixtures";

// S3 step for #326 (F6): a reversed sales invoice stays on Shitjet as "Stornuar", with its Storno,
// and has nothing left to collect. Everything goes through the screens, as the company admin.
test("S3 · a reversed sales invoice stays in Shitjet as Stornuar", async ({ page, kontix }) => {
  await kontix.signIn("companyAdmin");

  // Issue a small invoice to the seed customer.
  await page.goto("/sales/issue");
  await page.getByLabel("Klienti").selectOption({ label: "Liria Retailers" });
  await page.getByLabel("Çka shite?").selectOption({ index: 1 });
  await page.getByLabel("Përshkrimi").fill("E2E #326 Storno");
  // The money field takes the amount when it loses focus, as for a person pressing Tab.
  await page.getByLabel("Vlera pa TVSH").fill("1");
  await page.getByLabel("Vlera pa TVSH").press("Tab");
  await page.getByRole("button", { name: "Lësho", exact: true }).click();
  const issued = page.getByText(/U lëshua fatura SH-\d{4}-\d{4}/);
  await expect(issued).toBeVisible();
  const number = (await issued.textContent())!.match(/SH-\d{4}-\d{4}/)![0];

  // Reverse its entry from Regjistrimet.
  await page.goto("/journal");
  const entry = page.getByRole("listitem").filter({ hasText: `Faturë shitjeje ${number}` });
  await entry.getByRole("button", { name: "Storno", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Arsyeja").fill("E2E #326");
  await dialog.getByRole("button", { name: "Stornoje" }).click();
  await expect(dialog).toBeHidden();

  // Shitjet keeps the row, tagged and linked to the Storno, without "Arkëto".
  await page.goto("/sales");
  const row = page.getByRole("listitem").filter({ hasText: number });
  await expect(row).toContainText("Stornuar");
  await expect(row).toContainText(/Stornuar me RK-\d{4}-\d{4} më \d{2}\.\d{2}\.\d{4}/);
  await expect(row).not.toContainText("Pa paguar");
  await expect(page.getByRole("button", { name: `Arkëto faturën ${number}` })).toHaveCount(0);
});
