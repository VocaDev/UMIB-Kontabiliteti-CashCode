// Pajisjet (#233): a car with its own accumulated depreciation, sold, then the sale reversed and the car scrapped.
import { APP_URL } from "../environment";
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

// #378 review: a month before the sale shows the asset as held, with its cost in the total, and no way to change it.
test("a month before the sale shows the asset as held, and it can't be changed there", async ({ page, context, kontix }) => {
  const [year, month] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Belgrade" }).format(new Date()).split("-");
  test.skip(month === "01", "the sale needs a month after January, and a new company has no earlier year");
  await kontix.signUp("E2E Shitja më vonë");
  await kontix.createCompany({ name: "E2E Shitja më vonë SH.P.K.", nui: "811000378", vatRegistered: false });
  const dialog = page.getByRole("dialog");
  const at = (m: string) => context.addCookies([{ name: "kontix-business-period", value: `${year}-${m}`, url: APP_URL }]);
  const postMonth = async () => {
    await page.getByRole("button", { name: /^Regjistro amortizimin/ }).click();
    await dialog.getByRole("button", { name: "Regjistro", exact: true }).click();
    await expect(page.getByText(/Amortizimi i .+ u regjistrua në libra\./)).toBeVisible();
  };

  // Bought last December: 1 200.00 over 5 years, 20.00 a month from January.
  await at("01");
  await page.goto("/equipment");
  await page.getByRole("button", { name: "Shto pajisje" }).click();
  await dialog.getByLabel("Emri").fill("Furra elektrike");
  await dialog.getByLabel("Data e blerjes").fill(`${Number(year) - 1}-12-10`);
  await dialog.getByLabel("Kostoja pa TVSH").fill("1200,00");
  await dialog.getByLabel("Kostoja pa TVSH").press("Tab");
  await dialog.getByRole("button", { name: "Ruaj" }).click();
  await expect(dialog).toBeHidden();
  await postMonth();

  // Sold in February.
  await at("02");
  await page.goto("/equipment");
  await postMonth();
  await page.getByRole("button", { name: "Shit ose nxirr nga përdorimi Furra elektrike" }).click();
  await dialog.getByLabel("Çmimi i shitjes pa TVSH").fill("1160,00");
  await dialog.getByLabel("Çmimi i shitjes pa TVSH").press("Tab");
  await dialog.getByRole("button", { name: "Regjistro", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/Shitur më \d\d\.02\./)).toBeVisible();

  // January: held, its cost in the total, and neither Ndrysho nor Shit.
  await at("01");
  await page.goto("/equipment");
  await expect(page.getByText("Furra elektrike").first()).toBeVisible();
  await expect(page.getByText(/Shitur më/)).toHaveCount(0);
  await expect(page.getByRole("row").filter({ hasText: "Gjithsej" })).toContainText("1 200,00".replace(" ", "\u00a0"));
  await expect(page.getByRole("button", { name: "Ndrysho Furra elektrike" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Shit ose nxirr nga përdorimi Furra elektrike" })).toHaveCount(0);
});
