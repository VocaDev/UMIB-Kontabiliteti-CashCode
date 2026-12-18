import type { Locator, Page } from "@playwright/test";
import { APP_URL } from "../environment";
import { expect, test } from "../fixtures";

// Libri i madh on Raportet, and the VAT books as PDF on Muaji (#353). October 2026 is the seed's month.
const inMonth = (page: Page, month: string) =>
  page.context().addCookies([{ name: "kontix-business-period", value: month, url: APP_URL }]);

/** Unfolds an account and returns the balance after its last line, with the closing balance of its header. */
async function unfold(book: Locator, code: string) {
  const account = book.getByRole("listitem").filter({ hasText: `${code} ·` });
  await account.locator("summary").click();
  const table = account.getByRole("table");
  await expect(table.getByRole("row").last()).toContainText("Saldo përfundimtare"); // every line is loaded
  const last = await table.locator("tbody tr").last().getByRole("cell").last().innerText();
  const closing = await account.locator("summary > span").last().innerText();
  return { table, last, closing: closing.split("\n").at(-1)! };
}

/** The code, and the first and last balance of each account in an export of the open company. */
async function balances(page: Page, path: string, month: string, opening: number) {
  const response = await page.request.get(`${APP_URL}/api/export/${path}?period=${month}`);
  expect(response.status()).toBe(200);
  const rows = (await response.text()).trim().split("\r\n").slice(1).map((row) => row.split(","));
  const accounts = new Map<string, { opening: string; debit: string; credit: string; closing: string }>();
  for (const row of rows) {
    // The amounts are the last cells and are never quoted, whatever the names before them hold.
    const before = accounts.get(row[0]);
    accounts.set(row[0], { opening: before?.opening ?? row.at(opening)!, debit: row.at(-3)!, credit: row.at(-2)!, closing: row.at(-1)! });
  }
  return accounts;
}

test("Libri i madh unfolds an account down to its closing balance", async ({ page, kontix }) => {
  await kontix.signIn("companyAdmin");
  await inMonth(page, "2026-10");
  await page.goto("/business-reports");
  const book = page.getByRole("region", { name: "Libri i madh" });
  await expect(book.getByRole("table")).toHaveCount(0);

  const { table, last, closing } = await unfold(book, "2610");
  expect(last).toBe(closing);
  const payment = table.getByRole("row").filter({ hasText: "06.10.2026" }).filter({ hasText: "1 180,00" }).first();
  const number = payment.getByRole("link");
  const entryNo = await number.innerText();
  await number.click();
  await expect(page).toHaveURL(/\/journal#entry-/);
  await expect(page.locator(`[id="${new URL(page.url()).hash.slice(1)}"]`)).toContainText(entryNo);
});

test("Libri i madh has the trial balance's figures for every account, month after month", async ({ page, kontix }) => {
  await kontix.signIn("companyAdmin");
  for (const month of ["2026-10", "2026-11", "2026-12"]) {
    const trial = await balances(page, "trial-balance", month, -4);
    const ledger = await balances(page, "general-ledger", month, -1);
    const moved = [...trial].filter(([code, row]) => code !== "Gjithsej" && (row.debit !== "0.00" || row.credit !== "0.00"));
    expect([...ledger]).toEqual(moved.map(([code, row]) => [code, row]));
    if (month === "2026-10") expect(ledger.size).toBeGreaterThan(4);
  }
});

test("the freelancer reads the open client's Libri i madh", async ({ page, kontix }) => {
  await kontix.signIn("accountant");
  await inMonth(page, "2026-10");
  await page.goto("/reports");
  const { last, closing } = await unfold(page.getByRole("region", { name: "Libri i madh" }), "2410");
  expect(last).toBe(closing);
});

test("the CEO reads Libri i madh on a phone, and a number opens its entry", async ({ page, kontix }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await kontix.signIn("owner");
  await inMonth(page, "2026-10");
  await page.goto("/reports?tab=ledger");
  const { table, last, closing } = await unfold(page.getByRole("region", { name: "Libri i madh" }), "2610");
  expect(last).toBe(closing);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const number = table.getByRole("link").first();
  const entryNo = await number.innerText();
  await number.click();
  await expect(page).toHaveURL(/\/verification\?entry=\d+#verification-entry-/);
  await expect(page.getByRole("listitem").filter({ has: page.locator(`[id="${new URL(page.url()).hash.slice(1)}"]`) })).toContainText(entryNo);
});

test("a VAT book is asked for as PDF from Muaji", async ({ page, kontix }) => {
  await kontix.signIn("companyAdmin");
  await inMonth(page, "2026-10");
  await page.goto("/month");
  for (const name of ["Libri i shitjeve (PDF)", "Libri i blerjeve (PDF)"]) {
    await page.getByRole("button", { name }).click();
    await expect(page).toHaveURL(/\/month\?pdf=[\da-f-]{36}$/);
    // CI starts no Python worker, so the PDF stays in preparation here.
    await expect(page.getByRole("status").filter({ hasText: "PDF-ja po përgatitet" })).toBeVisible();
    await page.goto("/month");
  }
});
