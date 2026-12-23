// A11 (#237): the accountant imports client A's statement of two lines on Banka dhe arka, and on Pajtimi bankar
// links one to its invoice and writes the other, a bank charge, to its account. The difference is then 0, a second
// confirm of a line is refused, and client B has none of it. Only the import job's work is done by e2e/worker.ts.
import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import { APP_URL, kosovoToday } from "../../environment";
import { expect, test } from "../../fixtures";
import { finishImport, statementCsv, type StatementLine } from "../../worker";

const CLIENT_A = { name: "A11 A SH.P.K.", nui: "811000238" };
const CLIENT_B = { name: "A11 B SH.P.K.", nui: "811000239" };

async function addClient(page: Page, { name, nui }: { name: string; nui: string }) {
  await page.goto("/clients/new");
  await page.getByLabel("Emri i biznesit").fill(name);
  await page.getByLabel("NUI", { exact: true }).fill(nui);
  await page.getByLabel("Lloji i biznesit").selectOption("services");
  await page.getByLabel("A jeni të regjistruar për TVSH?").selectOption({ label: "Po" });
  await page.getByRole("button", { name: "Krijo klientin" }).click();
  await expect(page.getByRole("heading", { name: `${name}: hapat` })).toBeVisible();
  return (await page.context().cookies()).find((cookie) => cookie.name === "kontix-client")!.value;
}

async function expectPhone(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
}

const difference = (page: Page) => page.getByText("Diferenca, ekstrakti minus librat", { exact: true }).locator("..");
const waiting = (page: Page) => page.getByRole("region", { name: /Lëvizjet në pritje të barazimit/ });
const linked = (page: Page) => page.getByRole("region", { name: /Të lidhura me librat/ });

test("A11 · the accountant imports a client's statement and matches it, the difference is 0", async ({ page, context, kontix }) => {
  test.slow(); // two clients, an invoice, an import
  await page.setViewportSize({ width: 390, height: 844 });
  await kontix.signUp("E2E A11", "accountant");

  // No client yet: both bank pages lead to the first one.
  for (const path of ["/bank", "/reconciliation"]) {
    await page.goto(path);
    await expect(page.getByRole("main").getByRole("link", { name: "Klient i ri" })).toHaveAttribute("href", "/clients/new");
  }

  const clientB = await addClient(page, CLIENT_B);
  await addClient(page, CLIENT_A);

  // An open sale of 118,00 to A's customer.
  await page.goto("/partners");
  await page.getByLabel("Emri", { exact: true }).fill("A11 Blerësi");
  await page.getByLabel("NUI (opsional)").fill("811000307");
  await page.getByRole("button", { name: "Ruaj partnerin" }).click();
  await expect(page.getByText("Partneri u ruajt.")).toBeVisible();
  await page.goto("/sales/issue");
  await page.getByLabel("Klienti").selectOption({ label: "A11 Blerësi" });
  await page.getByLabel("Çka shite?").selectOption({ index: 1 });
  await page.getByLabel("Përshkrimi").fill("A11 Web");
  await page.getByLabel("Vlera pa TVSH").fill("100");
  await page.getByLabel("Vlera pa TVSH").press("Tab");
  await page.getByRole("button", { name: "Lësho", exact: true }).click();
  const issued = page.getByText(/U lëshua fatura SH-\d{4}-0001/);
  await expect(issued).toBeVisible();
  const number = (await issued.textContent())!.match(/SH-\d{4}-0001/)![0];

  // Banka dhe arka: no statement yet, then the import, with the client's first bank account.
  await page.goto("/bank");
  await expect(page.getByText(`Po shihni librat e ${CLIENT_A.name}`)).toBeVisible();
  await expect(page.getByText(/Ende pa ekstrakt të importuar/)).toBeVisible();
  await page.getByRole("link", { name: "Importo ekstraktin" }).click();
  await expect(page).toHaveURL(/\/bank\/import$/);
  await page.getByLabel("Emri i bankës").fill("E2E Banka A");
  await page.getByRole("button", { name: "Shto llogarinë" }).click();
  const account = page.getByLabel("Llogaria bankare");
  await expect(account).toBeVisible();

  const today = kosovoToday();
  const lines: StatementLine[] = [
    { date: today, amountCents: 11800, counterparty: "A11 Blerësi", reference: number, description: `Pagesë ${number}` },
    { date: today, amountCents: -250, counterparty: "E2E Banka A", reference: "KOM-1", description: "Komision bankar A11" },
  ];
  const csv = statementCsv(lines, 0);
  const fileName = `a11-${randomBytes(4).toString("hex")}.csv`;
  await account.selectOption({ index: 1 });
  await page.locator('input[type="file"]').setInputFiles({ name: fileName, mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
  await page.getByRole("button", { name: "Lexo skedarin" }).click();
  await expect(page.getByText(`Po lexohet ${fileName}`)).toBeVisible();
  finishImport({ fileName, csv, lines, openingCents: 0, companyNui: CLIENT_A.nui });
  await page.getByRole("button", { name: "Konfirmo" }).click();
  await expect(page.getByText("Lëvizje të shtuara te Banka: 2.")).toBeVisible();

  await page.goto("/bank");
  await expect(difference(page)).toContainText(/115,50/);
  await expect(page.getByRole("listitem").filter({ hasText: `Pagesë ${number}` })).toContainText("Pa pajtuar");
  await expectPhone(page);
  await page.getByRole("link", { name: "Pajto lëvizjet (2)" }).click();
  await expect(page).toHaveURL(/\/reconciliation$/);

  // The same page in a second tab, opened before anything is confirmed.
  const secondTab = await context.newPage();
  await secondTab.setViewportSize({ width: 390, height: 844 });
  await secondTab.goto("/reconciliation");
  const linkAgain = secondTab.getByRole("button", { name: `Lidhe me ${number}` });
  await expect(linkAgain).toBeVisible();

  // The safe line is accepted; the bank charge, which nothing explains, is written as an expense.
  await expect(waiting(page).getByRole("listitem").filter({ hasText: `Pagesë ${number}` })).toContainText("Përputhje e sigurt");
  await page.getByRole("button", { name: "Prano të sigurtat (1)" }).click();
  await expect(page.getByRole("status").filter({ hasText: "U lidhën: 1." })).toBeVisible();
  const charge = waiting(page).getByRole("listitem").filter({ hasText: "Komision bankar A11" });
  await expect(charge).toContainText("Pa asnjë gjurmë në libra");
  await charge.getByRole("button", { name: "Shkruaje si shpenzim" }).click();
  const choice = charge.getByLabel("Llogaria", { exact: true });
  await charge.getByRole("button", { name: "Regjistro në llogari" }).click();
  await expect(choice).toHaveAttribute("aria-invalid", "true");
  await choice.selectOption((await choice.locator("option").filter({ hasText: /^6810/ }).getAttribute("value"))!);
  await expectPhone(page);
  await charge.getByRole("button", { name: "Regjistro në llogari" }).click();
  await expect(charge).toHaveCount(0);
  await expect(linked(page).getByRole("listitem").filter({ hasText: "Komision bankar A11" })).toContainText(/U lidh me RK-/);
  await expect(difference(page)).toContainText(/(^|[^\d])0,00/);

  // The second tab confirms the line again: refused, and the books don't move.
  // The answer is read before the page gets it: the refresh that follows can drop it from the browser.
  const answers: string[] = [];
  await secondTab.route("**/reconciliation", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const response = await route.fetch();
    answers.push(await response.text());
    await route.fulfill({ response });
  });
  await linkAgain.click();
  await expect.poll(() => answers.join()).toContain("alreadyMatched");
  await expect(linkAgain).toHaveCount(0);
  await expect(linked(secondTab).getByRole("listitem").filter({ hasText: `Pagesë ${number}` })).toHaveCount(1);
  await expect(difference(secondTab)).toContainText(/(^|[^\d])0,00/);
  await secondTab.close();
  await page.goto("/invoices");
  await expect(page.getByRole("listitem").filter({ hasText: number })).toContainText("E paguar");

  // Client B: no statement, no line, nothing of A's.
  await context.addCookies([{ name: "kontix-client", value: clientB, url: APP_URL }]);
  for (const path of ["/bank", "/reconciliation"]) {
    await page.goto(path);
    await expect(page.getByText(`Po shihni librat e ${CLIENT_B.name}`)).toBeVisible();
    await expect(page.getByText(/Ende pa ekstrakt të importuar/)).toBeVisible();
    await expect(page.getByText(`Pagesë ${number}`)).toHaveCount(0);
    await expect(page.getByText("Komision bankar A11")).toHaveCount(0);
  }
});
