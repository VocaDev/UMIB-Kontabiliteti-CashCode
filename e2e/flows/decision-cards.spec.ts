import { expect, test } from "../fixtures";

// #219: a debt from before Kontix and a month's payroll are on the cards of Përmbledhja, and are settled from the lists.
test("cards · an old debt is collected, the wage tax is paid, and the totals follow", async ({ page, kontix }) => {
  test.slow();
  await kontix.signUp("E2E Kartat");
  await kontix.createCompany({ name: "E2E Kartat SH.P.K.", nui: "811000333", vatRegistered: true });
  await page.getByRole("link", { name: "Vendos gjendjen fillestare" }).click();
  for (const [label, amount] of [["Para në bankë", "1000,00"], ["Klientët më detyrohen", "400,00"], ["Unë u detyrohem furnitorëve", "80,00"]]) {
    const input = page.getByRole("textbox", { name: label, exact: true });
    await input.fill(amount);
    await input.press("Tab");
  }
  await page.getByRole("button", { name: "Regjistro gjendjen fillestare" }).click();
  await expect(page.getByText(/Gjendja fillestare është regjistruar/)).toBeVisible();

  await page.goto("/salaries");
  await page.getByRole("button", { name: "Shto punonjës" }).click();
  const employee = page.getByRole("dialog", { name: "Punonjës i ri" });
  await employee.getByLabel("Emri dhe mbiemri").fill("Drita Hoxha");
  await employee.getByLabel("Paga bruto mujore").fill("800,00");
  await employee.getByLabel("Paga bruto mujore").press("Tab");
  await employee.getByRole("button", { name: "Ruaj" }).click();
  await expect(employee).toBeHidden();
  await page.getByRole("button", { name: /^Regjistro pagat e / }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Regjistro", exact: true }).click();
  await expect(page.getByText(/^Pagat e .* u regjistruan në libra\.$/)).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/business-summary");
  const owed = page.getByRole("region", { name: "Kush ju detyrohet" });
  const owing = page.getByRole("region", { name: "Çka keni për të paguar" });
  await expect(page.getByRole("region", { name: "Paratë në 30 ditët e ardhshme" })).toContainText("Tatimi në paga");
  await expect(page.getByRole("region", { name: "Fitimi në 6 muajt e fundit" })).toBeVisible();
  await expect(owed).toContainText("400,00");
  // 80,00 to suppliers, 713,00 net, 47,00 wage tax and 80,00 pension.
  await expect(owing).toContainText("920,00");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await owed.getByRole("link", { name: "Arkëto: Gjendje nga para Kontix-it" }).click();
  await expect(page).toHaveURL(/\/sales#pa-fature$/);
  const debts = page.getByRole("region", { name: "Borxhe pa faturë" });
  await debts.getByRole("button", { name: "Arkëto", exact: true }).click();
  await debts.getByLabel("Shuma e arkëtuar").fill("150,00");
  await debts.getByLabel("Shuma e arkëtuar").press("Tab");
  await debts.getByRole("button", { name: "Në bankë" }).click();
  await expect(debts).toContainText("250,00");

  await page.goto("/expenses");
  const payroll = page.getByRole("region", { name: "Pagat, tatimet dhe kontributet" });
  const tax = payroll.getByRole("listitem").filter({ hasText: "Tatimi në paga" });
  await tax.getByRole("button", { name: "Paguaj", exact: true }).click();
  await tax.getByRole("button", { name: "Nga banka" }).click();
  await expect(tax).toHaveCount(0);

  await page.goto("/business-summary");
  await expect(owed).toContainText("250,00");
  await expect(owing).toContainText("873,00");
  await expect(owing).not.toContainText("Tatimi në paga");
});
