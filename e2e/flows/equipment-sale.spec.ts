// Pajisjet (#233): a car with its own accumulated depreciation, sold, then the sale reversed and the car scrapped.
import { expect, test } from "../fixtures";

test("an asset is sold with its gain, and a reversed sale brings it back", async ({ page, kontix }) => {
  await kontix.signUp("E2E Shitja e pajisjes");
  await expect(page).toHaveURL(/\/kompania-e-re$/);
  await kontix.createCompany({ name: "E2E Shitja e pajisjes SH.P.K.", nui: "811000233", vatRegistered: false });
  await expect(page.getByRole("heading", { name: "Përmbledhja" })).toBeVisible();

  await page.goto("/equipment");
  const dialog = page.getByRole("dialog");
  // Bought this month, so no month of it waits for depreciation: what is left in the books is the whole cost.
  await page.getByRole("button", { name: "Shto pajisje" }).click();
  await dialog.getByLabel("Emri").fill("Vetura e dërgesave");
  await dialog.getByLabel("Kostoja pa TVSH").fill("6000,00");
  await dialog.getByLabel("Kostoja pa TVSH").press("Tab");
  await dialog.getByLabel("Llogaria e pajisjes").selectOption({ label: "1210 Automjetet" });
  await expect(dialog.getByLabel("Llogaria e amortizimit të akumuluar").locator("option:checked")).toHaveText(/^1291 /);
  await dialog.getByRole("button", { name: "Ruaj" }).click();
  await expect(dialog).toBeHidden();

  const sell = page.getByRole("button", { name: "Shit ose nxirr nga përdorimi Vetura e dërgesave" });
  const dispose = async (price: string, result: string) => {
    await sell.click();
    await dialog.getByLabel("Çmimi i shitjes pa TVSH").fill(price);
    await dialog.getByLabel("Çmimi i shitjes pa TVSH").press("Tab");
    await expect(dialog.getByText(result)).toBeVisible();
    await dialog.getByRole("button", { name: "Regjistro", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(sell).toHaveCount(0);
  };
  await dispose("6140,00", "Fitim: 140,00 €");
  await expect(page.getByText(/Shitur më .+, fitim 140,00 €/)).toBeVisible();

  // Storno from Regjistrimet: the car is back, and can be scrapped.
  await page.goto("/journal");
  await page.getByRole("listitem").filter({ hasText: "Shitja e pajisjes · Vetura" }).getByRole("button", { name: "Storno", exact: true }).click();
  await dialog.getByLabel("Arsyeja").fill("E2E #233");
  await dialog.getByRole("button", { name: "Stornoje" }).click();
  await expect(dialog).toBeHidden();
  await page.goto("/equipment");
  await dispose("0", "Humbje: 6 000,00 €");
  await expect(page.getByText(/Nxjerrë nga përdorimi më .+, humbje 6.000,00 €/)).toBeVisible();
});
