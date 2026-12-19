// #229 (#371 review): the payroll and depreciation rows on Periudhat of the open client lead to Pagat and
// Pajisjet of that same client and month, as they do on Muaji of an own business. Client B, with no employee
// and no asset, has neither row.
import type { Page } from "@playwright/test";
import { APP_URL } from "../../environment";
import { expect, test } from "../../fixtures";

async function addClient(page: Page, name: string, nui: string) {
  await page.goto("/clients");
  await page.getByRole("link", { name: "Klient i ri" }).click();
  await page.getByLabel("Emri i biznesit").fill(name);
  await page.getByLabel("NUI", { exact: true }).fill(nui);
  await page.getByLabel("Lloji i biznesit").selectOption("services");
  await page.getByLabel("A jeni të regjistruar për TVSH?").selectOption({ label: "Jo" });
  await page.getByRole("button", { name: "Krijo klientin" }).click();
  await expect(page.getByRole("heading", { name: `${name}: hapat` })).toBeVisible();
  return (await page.context().cookies()).find((cookie) => cookie.name === "kontix-client")!.value;
}

test("the payroll and depreciation rows of the open client lead to its Pagat and Pajisjet", async ({ page, context, kontix }) => {
  test.slow(); // two clients, four screens
  const [year] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Belgrade" }).format(new Date()).split("-");
  const dialog = page.getByRole("dialog");
  const money = async (label: string, amount: string) => {
    const field = page.getByLabel(label);
    await field.fill(amount);
    await field.press("Tab"); // the money field takes the amount when it loses focus
  };

  await kontix.signUp("E2E Periudhat", "accountant");
  const clientB = await addClient(page, "Klienti Pa Punonjës SH.P.K.", "811000371");
  await addClient(page, "Klienti Me Punonjës SH.P.K.", "811000372");
  await context.addCookies([{ name: "kontix-business-period", value: `${year}-01`, url: APP_URL }]);

  // The open client gets an employee from January and a machine bought last December.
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

  const open = { payroll: "Pagat e muajit nuk janë regjistruar ende.", depreciation: "Amortizimi i muajit nuk është regjistruar ende." };
  await page.goto("/periods");
  await expect(page.getByText("Librat e vërteta të Klienti Me Punonjës SH.P.K.")).toBeVisible();
  for (const text of Object.values(open)) await expect(page.getByText(text)).toBeVisible();

  // Payroll: the row's link opens Pagat of this client and month, and posting it ticks the row.
  await page.getByRole("listitem").filter({ hasText: open.payroll }).getByRole("link").click();
  await expect(page).toHaveURL(/\/salaries$/);
  await expect(page.getByText("Arta Krasniqi").first()).toBeVisible();
  await page.getByRole("button", { name: /^Regjistro pagat e janar/ }).click();
  await dialog.getByRole("button", { name: "Regjistro", exact: true }).click();
  await expect(page.getByText(/Pagat e janar \d{4} u regjistruan në libra\./)).toBeVisible();

  // Depreciation: the same way.
  await page.goto("/periods");
  await expect(page.getByText("Pagat e muajit janë regjistruar")).toBeVisible();
  await page.getByRole("listitem").filter({ hasText: open.depreciation }).getByRole("link").click();
  await expect(page).toHaveURL(/\/equipment$/);
  await expect(page.getByText("Furra elektrike").first()).toBeVisible();
  await page.getByRole("button", { name: /^Regjistro amortizimin/ }).click();
  await dialog.getByRole("button", { name: "Regjistro", exact: true }).click();
  await expect(page.getByText(/Amortizimi i .+ u regjistrua në libra\./)).toBeVisible();
  await page.goto("/periods");
  await expect(page.getByText("Amortizimi i muajit është regjistruar")).toBeVisible();

  // Client B has no employee and no asset: neither row.
  await context.addCookies([{ name: "kontix-client", value: clientB, url: APP_URL }]);
  await page.goto("/periods");
  await expect(page.getByText("Librat e vërteta të Klienti Pa Punonjës SH.P.K.")).toBeVisible();
  await expect(page.getByText(/^Pagat e muajit/)).toHaveCount(0);
  await expect(page.getByText(/^Amortizimi i muajit/)).toHaveCount(0);
});
