import { expect, test } from "../fixtures";

// #392: the cost of the goods sold. A shop buys goods for 1,000.00, sells for 900.00 and counts 400.00 left: the cost
// is 600.00, and the profit on the goods 300.00.
test("goods · counting what is left posts the cost of what was sold", async ({ page, kontix }) => {
  test.slow();
  await kontix.signUp("E2E Malli");
  await kontix.createCompany({ name: "E2E Malli SH.P.K.", nui: "811000393", vatRegistered: false });

  await page.goto("/expenses/new");
  await page.getByLabel("Çka bleve?").selectOption({ label: "Mallra për rishitje" });
  await page.getByLabel("Sa kushtoi?").fill("1000,00");
  await page.getByLabel("Sa kushtoi?").press("Tab");
  await page.getByText("Nga banka", { exact: true }).click();
  await page.getByRole("button", { name: "Regjistro", exact: true }).click();
  await expect(page.getByText(/U regjistrua: Mallra për rishitje/)).toBeVisible();

  await page.goto("/sales/manual");
  await page.getByLabel("Prej nga erdhën?").selectOption({ label: "Shitje produktesh" });
  await page.getByLabel("Sa para hynë?").fill("900,00");
  await page.getByLabel("Sa para hynë?").press("Tab");
  await page.getByText("Në bankë", { exact: true }).click();
  await page.getByRole("button", { name: "Regjistro", exact: true }).click();
  await expect(page.getByText(/U regjistrua: Shitje produktesh/)).toBeVisible();

  await page.goto("/month");
  await expect(page.getByText("Duhet numëruar", { exact: true })).toBeVisible();
  const left = page.getByLabel(/Sa mall ju ka mbetur më/);
  await left.fill("1200,00");
  await left.press("Tab");
  await expect(page.getByRole("button", { name: "Regjistro koston" })).toBeDisabled();
  await left.fill("400,00");
  await left.press("Tab");
  await expect(page.getByText("Kostoja e mallit të shitur: 600,00 €")).toBeVisible();
  await page.getByRole("button", { name: "Regjistro koston" }).click();
  await expect(page.getByText("U numërua", { exact: true })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Fitimi nga shitja e mallit" })).toContainText("300,00");

  await page.goto("/expenses");
  await expect(page.getByRole("listitem").filter({ hasText: "Kostoja e mallrave të shitura" }).first()).toContainText("600,00");
});
