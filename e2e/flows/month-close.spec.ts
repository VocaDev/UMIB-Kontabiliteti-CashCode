import { APP_URL } from "../environment";
import { expect, test } from "../fixtures";

// S7 (#190, #229): a month with a sale, an employee and a machine is closed. Muaji asks for the payroll, the
// depreciation and the VAT return, its links lead to them, and the seal opens only when all three are done.
// Then the month refuses a posting. January, the first month to seal, as the admin of a company of its own.
test("S7 · a month seals only after payroll, depreciation and VAT, and then refuses a posting", async ({ page, context, kontix }) => {
  test.slow(); // a whole month, eight screens
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Belgrade" }).format(new Date());
  const [year, month] = today.split("-");
  test.skip(month === "01", "VAT is declared after the month ends, and a new company has no earlier month");

  await kontix.signUp("E2E S7");
  await kontix.createCompany({ name: "E2E Mbyllja SH.P.K.", nui: "811000229", vatRegistered: true });
  await context.addCookies([{ name: "kontix-business-period", value: `${year}-01`, url: APP_URL }]);
  const dialog = page.getByRole("dialog");
  const money = async (label: string, amount: string) => {
    const field = page.getByLabel(label);
    await field.fill(amount);
    await field.press("Tab"); // the money field takes the amount when it loses focus
  };

  // A sale with VAT, 100.00 + 18.00.
  await page.goto("/partners");
  await page.getByLabel("Emri", { exact: true }).fill("Klienti S7");
  await page.getByRole("button", { name: "Ruaj partnerin" }).click();
  await expect(page.getByText("Partneri u ruajt.")).toBeVisible();
  await page.goto("/sales/issue");
  await page.getByLabel("Klienti").selectOption({ label: "Klienti S7" });
  await page.getByLabel("Çka shite?").selectOption({ index: 1 });
  await page.getByLabel("Data e faturës").fill(`20.01.${year}`);
  await page.getByLabel("Data e faturës").press("Tab");
  await page.getByLabel("Përshkrimi").fill("E2E S7");
  await money("Çmimi pa TVSH", "100,00");
  await page.getByRole("button", { name: "Lësho", exact: true }).click();
  await expect(page.getByText(/U lëshua fatura SH-\d{4}-\d{4}, 118,00 €/)).toBeVisible();

  // An employee from January, and a machine bought last December: 1 200.00 over 5 years is 20.00 a month.
  await page.goto("/salaries");
  await page.getByRole("button", { name: "Shto punonjës" }).click();
  await dialog.getByLabel("Emri dhe mbiemri").fill("Arta Krasniqi");
  await money("Paga bruto mujore", "800,00");
  await dialog.getByRole("button", { name: "Ruaj", exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.goto("/equipment");
  await page.getByRole("button", { name: "Shto pajisje" }).click();
  await dialog.getByLabel("Emri").fill("Furra elektrike");
  await dialog.getByLabel("Data e blerjes").fill(`${Number(year) - 1}-12-10`);
  await money("Kostoja pa TVSH", "1200,00");
  await dialog.getByRole("button", { name: "Ruaj", exact: true }).click();
  await expect(dialog).toBeHidden();

  // The checklist names what is missing, and the seal stays closed.
  await page.goto("/month");
  const seal = page.getByRole("button", { name: "Vulos muajin", exact: true });
  const open = { vat: "TVSH-ja e muajit nuk është deklaruar ende.", payroll: "Pagat e muajit nuk janë regjistruar ende.",
    depreciation: "Amortizimi i muajit nuk është regjistruar ende." };
  for (const text of Object.values(open)) await expect(page.getByText(text)).toBeVisible();
  await expect(seal).toBeDisabled();

  // Payroll: the link of its row, then 800.00 gross.
  await page.getByRole("listitem").filter({ hasText: open.payroll }).getByRole("link").click();
  await expect(page).toHaveURL(/\/salaries$/);
  await page.getByRole("button", { name: /^Regjistro pagat e janar/ }).click();
  await expect(dialog).toContainText("800,00 €");
  await dialog.getByRole("button", { name: "Regjistro", exact: true }).click();
  await expect(page.getByText(/Pagat e janar \d{4} u regjistruan në libra\./)).toBeVisible();

  // Depreciation: the same way, 20.00.
  await page.goto("/month");
  await expect(page.getByText("Pagat e muajit janë regjistruar")).toBeVisible();
  await page.getByRole("listitem").filter({ hasText: open.depreciation }).getByRole("link").click();
  await expect(page).toHaveURL(/\/equipment$/);
  await page.getByRole("button", { name: /^Regjistro amortizimin/ }).click();
  await expect(dialog).toContainText("20,00 €");
  await dialog.getByRole("button", { name: "Regjistro", exact: true }).click();
  await expect(page.getByText(/Amortizimi i .+ u regjistrua në libra\./)).toBeVisible();

  // VAT: the four steps of Muaji. Until the EDI number is saved the seal stays closed.
  await page.goto("/month");
  await expect(page.getByText("Amortizimi i muajit është regjistruar")).toBeVisible();
  await expect(seal).toBeDisabled();
  await page.getByRole("button", { name: "I shkarkova", exact: true }).click();
  await page.getByRole("button", { name: "E dorëzova në EDI", exact: true }).click();
  await page.getByLabel("Numri i konfirmimit nga EDI").fill("EDI-S7-01");
  await page.getByRole("button", { name: "Ruaj", exact: true }).click();
  await expect(page.getByText("TVSH-ja e muajit është deklaruar")).toBeVisible();

  // Everything is done: the month seals.
  await seal.click();
  await dialog.getByLabel("Arsyeja").fill("Janari u kontrollua");
  await dialog.getByRole("button", { name: "Vulose muajin", exact: true }).click();
  await expect(page.getByRole("region", { name: "Muaji është vulosur" })).toContainText("Arsyeja: Janari u kontrollua");

  // A sealed month takes no entry.
  await page.goto("/journal/new");
  await page.getByLabel("Data", { exact: true }).fill(`15.01.${year}`);
  await page.getByLabel("Data", { exact: true }).press("Tab");
  await page.getByLabel("Përshkrimi", { exact: true }).fill("E2E S7 pas vulosjes");
  await page.getByLabel("Rreshti 1: Llogaria").selectOption({ label: "2650 Arka" });
  await page.getByLabel("Rreshti 2: Llogaria").selectOption({ label: "7010 Shitja e produkteve" });
  for (const [label, n] of [["Debi", 0], ["Kredi", 1]] as const) {
    const amount = page.getByLabel(label, { exact: true }).nth(n);
    await amount.fill("50,00");
    await amount.press("Tab");
  }
  await expect(page.getByText("Muaji janar është mbyllur. Zgjidhni një datë në një muaj të hapur.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Posto regjistrimin" })).toBeDisabled();
  await page.goto("/journal");
  await expect(page.getByText("E2E S7 pas vulosjes")).toHaveCount(0);
});
