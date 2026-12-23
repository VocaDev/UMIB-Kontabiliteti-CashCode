import { expect, test } from "../fixtures";

// #392: the 9% tax held back from rent. An unpaid rent: the landlord is owed the rest, Muaji shows the WR amount, and
// the tax is paid to ATK from Shpenzimet. A landlord first marked exempt can still have the tax held back later.
test("rent · the tax is held back, declared on Muaji and paid to ATK", async ({ page, kontix }) => {
  test.slow();
  await kontix.signUp("E2E Qiraja");
  await kontix.createCompany({ name: "E2E Qiraja SH.P.K.", nui: "811000392", vatRegistered: true });

  await page.goto("/expenses/new");
  await page.getByLabel("Çka bleve?").selectOption({ label: "Qiraja" });
  await expect(page.getByText("A e mbani tatimin prej 9% për ATK-në?")).toBeVisible();
  await page.getByRole("button", { name: "+ Furnitor i ri" }).click();
  await page.getByLabel("Emri i furnitorit").fill("E2E Prona SH.P.K.");
  await page.getByLabel("NUI (nuk është e detyrueshme)").fill("811000004");
  await page.getByRole("button", { name: "Shto furnitorin" }).click();
  await expect(page.getByLabel("Emri i furnitorit")).toHaveCount(0);
  await page.getByLabel("Sa është qiraja?").fill("354,00");
  await page.getByLabel("Sa është qiraja?").press("Tab");
  await expect(page.getByText("Qiradhënësit i paguani 327,00 €, ndërsa 27,00 € ia paguani ATK-së")).toBeVisible();
  await page.getByText("Ende s'e kam paguar", { exact: true }).click();
  await page.getByLabel("Numri i faturës").fill("E2E-QIRA");
  await page.getByRole("button", { name: "Regjistro", exact: true }).click();
  await expect(page.getByText(/U regjistrua fatura E2E-QIRA.*Qiradhënësit i takojnë 327,00 €, ATK-së 27,00 €/)).toBeVisible();

  // A second rent, paid in cash to a landlord who is exempt.
  await page.getByRole("button", { name: "Shto një tjetër" }).click();
  await page.getByLabel("Çka bleve?").selectOption({ label: "Qiraja" });
  await page.getByLabel("Sa është qiraja?").fill("91,00");
  await page.getByLabel("Sa është qiraja?").press("Tab");
  await page.getByText("Jo", { exact: true }).click();
  await page.getByText("Jo, qiradhënësi është i liruar", { exact: true }).click();
  await page.getByText("Para në dorë", { exact: true }).last().click();
  await page.getByRole("button", { name: "Regjistro", exact: true }).click();
  await expect(page.getByText(/U regjistrua: Qiraja, 91,00 €/)).toBeVisible();

  await page.goto("/month");
  await expect(page.getByRole("heading", { name: "Tatimi në qira (formulari WR)" })).toBeVisible();
  const total = page.getByRole("listitem").filter({ hasText: "Për t'u deklaruar dhe paguar deri më" });
  await expect(total).toContainText("27,00");
  const exempt = page.getByRole("listitem").filter({ hasText: "Qiradhënësi është i liruar, ndaj nuk mbahet tatim." });
  await exempt.getByRole("button", { name: "Po, regjistro 9,00 € për ATK-në" }).click();
  await expect(total).toContainText("36,00");

  await page.goto("/expenses");
  await expect(page.getByRole("listitem").filter({ hasText: "E2E-QIRA" }).filter({ has: page.getByRole("button", { name: "Paguaj", exact: true }) })).toContainText("327,00");
  const tax = page.locator("#pagat").getByRole("listitem").filter({ hasText: "Tatimi në qira" });
  await expect(tax).toContainText("36,00");
  await tax.getByRole("button", { name: "Paguaj", exact: true }).click();
  await tax.getByRole("button", { name: "Nga banka" }).click();
  await expect(tax).toHaveCount(0);
});
