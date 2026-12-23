import type { Page } from "@playwright/test";
import { APP_URL, kosovoToday } from "../environment";
import { expect, test } from "../fixtures";

// S2 (#192, #330): an expense and a sale typed by hand, in plain words, land in the books as the
// accounts say. Checked against the trial balance of the month (debit and credit per account), as
// the company admin of a company of its own. Then the same in a company that isn't VAT-registered:
// no VAT question, no VAT lines.

/** Debit and credit of every account that moved in the month, as "debit/credit", from the trial balance CSV. */
async function moved(page: Page, month: string) {
  const response = await page.request.get(`${APP_URL}/api/export/trial-balance?period=${month}`);
  expect(response.status()).toBe(200);
  const rows = (await response.text()).trim().split("\r\n").slice(1, -1).map((row) => row.split(","));
  // The amounts are the last cells and are never quoted, whatever the account names before them hold.
  return Object.fromEntries(rows.filter((row) => row.at(-3) !== "0.00" || row.at(-2) !== "0.00")
    .map((row) => [row[0], `${row.at(-3)}/${row.at(-2)}`]));
}

test("S2 · an expense and a sale typed by hand post the right lines, with and without VAT", async ({ page, kontix }) => {
  test.slow(); // two companies, four forms
  const today = kosovoToday();
  const [year, month, day] = today.split("-"); // the form starts on today
  const date = `${day}.${month}.${year}`;
  const money = async (label: string, amount: string) => {
    const field = page.getByLabel(label);
    await field.fill(amount);
    await field.press("Tab"); // the money field takes the amount when it loses focus
  };
  const sale = async (vat: boolean) => {
    await page.goto("/sales/manual");
    await page.getByLabel("Prej nga erdhën?").selectOption({ label: "Shërbime" });
    await money("Sa para hynë?", "236,00");
    if (vat) await page.getByRole("main").getByText("Po, 18%", { exact: true }).click();
    else await expect(page.getByText("A ka TVSH?")).toHaveCount(0);
    await page.getByRole("main").getByText("Para në dorë", { exact: true }).click();
    await page.getByRole("button", { name: "Regjistro", exact: true }).click();
    await expect(page.getByText(`U regjistrua: Shërbime, 236,00 €, më ${date}.`)).toBeVisible();
  };
  const expense = async (vat: boolean) => {
    await page.goto("/expenses/new");
    await page.getByLabel("Çka bleve?").selectOption({ label: "Materiale zyre" });
    if (vat) {
      // With deductible VAT the purchase book needs the supplier's NUI, so the form asks for one.
      await page.getByRole("button", { name: "+ Furnitor i ri" }).click();
      await page.getByLabel("Emri i furnitorit").fill("Furnitori S2");
      await page.getByLabel("NUI (nuk është e detyrueshme)").fill("811000192");
      await page.getByRole("button", { name: "Shto furnitorin" }).click();
      await expect(page.getByLabel("Emri i furnitorit")).toHaveCount(0); // added and chosen
    }
    await money("Sa kushtoi?", "118,00");
    if (vat) await page.getByRole("main").getByText("Po, 18%", { exact: true }).click();
    else await expect(page.getByText("A ka TVSH?")).toHaveCount(0);
    await page.getByRole("main").getByText("Para në dorë", { exact: true }).click();
    await page.getByRole("button", { name: "Regjistro", exact: true }).click();
    await expect(page.getByText(`U regjistrua: Materiale zyre, 118,00 €, më ${date}.`)).toBeVisible();
  };

  // A VAT-registered company: the sale first, so the cash never goes below zero.
  await kontix.signUp("E2E S2");
  await kontix.createCompany({ name: "E2E Me TVSH SH.P.K.", nui: "811001921", vatRegistered: true });
  await sale(true);
  await expense(true);
  expect(await moved(page, `${year}-${month}`)).toEqual({
    "2650": "236.00/118.00", // the cash: 236.00 in, 118.00 out
    "4710": "18.00/0.00", // VAT to deduct
    "4720": "0.00/36.00", // VAT to pay
    "6600": "100.00/0.00", // office supplies, without VAT
    "7020": "0.00/200.00", // services sold, without VAT
  });

  // A company that isn't VAT-registered: the whole amount is the expense and the sale.
  await kontix.createCompany({ name: "E2E Pa TVSH SH.P.K.", nui: "811001922", vatRegistered: false });
  await sale(false);
  await expense(false);
  expect(await moved(page, `${year}-${month}`)).toEqual({
    "2650": "236.00/118.00",
    "6600": "118.00/0.00",
    "7020": "0.00/236.00",
  });
});
