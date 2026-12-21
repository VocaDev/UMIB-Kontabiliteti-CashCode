import { expect, test } from "../fixtures";

// S4: post a real bill and pay it in two installments through the screens.
test("S4 · supplier bill, part payment and final payment", async ({ page, kontix }) => {
  test.slow();
  await kontix.signUp("E2E Shpenzimet");
  await kontix.createCompany({ name: "E2E Shpenzimet SH.P.K.", nui: "811000222", vatRegistered: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/expenses/new");
  await page.getByLabel("Çka bleve?").selectOption({ label: "Rryma" });
  await page.getByRole("button", { name: "+ Furnitor i ri" }).click();
  await page.getByLabel("Emri i furnitorit").fill("E2E Furnitor SH.P.K.");
  await page.getByLabel("NUI (nuk është e detyrueshme)").fill("811000004");
  await page.getByRole("button", { name: "Shto furnitorin" }).click();
  await expect(page.getByLabel("Emri i furnitorit")).toHaveCount(0);
  await page.getByLabel("Sa kushtoi?").fill("54,00");
  await page.getByLabel("Sa kushtoi?").press("Tab");
  await page.getByText("Po, 8%", { exact: true }).click();
  await page.getByText("Ende s'e kam paguar", { exact: true }).click();
  await page.getByLabel("Numri i faturës").fill("E2E-S4");
  await page.getByRole("button", { name: "Regjistro", exact: true }).click();
  await expect(page.getByText(/U regjistrua fatura E2E-S4/)).toBeVisible();
  await page.goto("/expenses");
  const bill = page.getByRole("listitem").filter({ hasText: "E2E-S4" }).filter({ has: page.getByRole("button", { name: "Paguaj", exact: true }) });
  await expect(bill).toContainText("54,00");
  await bill.getByRole("button", { name: "Paguaj", exact: true }).click();
  const choosing = page.getByRole("listitem").filter({ hasText: "E2E-S4" }).filter({ has: page.getByLabel("Shuma për pagesë") });
  await choosing.getByLabel("Shuma për pagesë").fill("20,00");
  await choosing.getByLabel("Shuma për pagesë").press("Tab");
  await choosing.getByRole("button", { name: "Nga banka" }).click();
  await expect(bill).toContainText("34,00");
  await bill.getByRole("button", { name: "Paguaj", exact: true }).click();
  await expect(choosing.getByLabel("Shuma për pagesë")).toHaveValue("34,00");
  await choosing.getByRole("button", { name: "Nga banka" }).click();
  await expect(page.getByText("Nuk keni fatura të papaguara.")).toBeVisible();
});

