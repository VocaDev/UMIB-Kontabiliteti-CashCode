import { randomBytes } from "node:crypto";
import { kosovoToday } from "../environment";
import { expect, test } from "../fixtures";
import { bankBookCents, finishImport, statementCsv, type StatementLine } from "../worker";

// S6 (#179): an open invoice is paid into the bank, the statement is imported, "Prano të sigurtat" links
// it, and the difference on Banka is 0. Only the import job's work (reading the CSV) is done by
// e2e/worker.ts, as CI starts no Python service; the rest goes through the screens as the company admin.
test("S6 · import a statement, accept the safe match, and the difference is 0", async ({ page, kontix }) => {
  await kontix.signIn("companyAdmin");
  const today = kosovoToday();

  // An open invoice with a total no other flow uses, so its match is the line's only one.
  await page.goto("/sales/issue");
  await page.getByLabel("Klienti").selectOption({ label: "Liria Retailers" });
  await page.getByLabel("Çka shite?").selectOption({ index: 1 });
  await page.getByLabel("Përshkrimi").fill("E2E S6 bank");
  // The money field takes the amount when it loses focus, as for a person pressing Tab.
  await page.getByLabel("Çmimi pa TVSH").fill("37,13");
  await page.getByLabel("Çmimi pa TVSH").press("Tab");
  await page.getByRole("button", { name: "Lësho", exact: true }).click();
  const issued = page.getByText(/U lëshua fatura SH-\d{4}-\d{4}, [\d\s  .]+,\d{2} €/);
  await expect(issued).toBeVisible();
  const [, number, total] = /(SH-\d{4}-\d{4}), ([\d\s  .]+,\d{2}) €/.exec((await issued.textContent())!)!;
  const totalCents = Number(total.replace(/[\s  .]/g, "").replace(",", ""));

  // A bank account to import into, added through the screen the first time.
  await page.goto("/business-bank/import");
  const addAccount = page.getByRole("heading", { name: "Shto llogarinë bankare" });
  if (await addAccount.isVisible()) {
    await page.getByLabel("Emri i bankës").fill("E2E Banka");
    await page.getByRole("button", { name: "Shto llogarinë" }).click();
    await expect(addAccount).toBeHidden();
  }

  // One line: today, the invoice's exact total, its number in the reference. It opens from the books.
  const lines: StatementLine[] = [{ date: today, amountCents: totalCents, counterparty: "Liria Retailers", reference: number, description: `Pagesë ${number}` }];
  const openingCents = bankBookCents();
  const csv = statementCsv(lines, openingCents);
  const fileName = `s6-${randomBytes(4).toString("hex")}.csv`;
  await page.getByLabel("Llogaria bankare").selectOption({ index: 1 });
  await page.locator('input[type="file"]').setInputFiles({ name: fileName, mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
  await page.getByRole("button", { name: "Lexo skedarin" }).click();
  await expect(page.getByText(`Po lexohet ${fileName}`)).toBeVisible();

  finishImport({ fileName, csv, lines, openingCents });
  await page.getByRole("button", { name: "Konfirmo" }).click();
  await expect(page.getByText("Lëvizje të shtuara te Banka: 1.")).toBeVisible();

  // Banka: the line shows its text and the safe match; "Prano të sigurtat" links it.
  await page.goto("/business-bank");
  const line = page.getByRole("listitem").filter({ hasText: `Pagesë ${number}` });
  await expect(line).toContainText("Përputhje e sigurt");
  await expect(line).toContainText(`Fatura ${number}`);
  await page.getByRole("button", { name: /^Prano të sigurtat/ }).click();
  await expect(page.getByRole("status").filter({ hasText: /U lidhën: [1-9]/ })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("region", { name: /Të lidhura me librat/ }).getByText(`Pagesë ${number}`)).toBeVisible();
  const difference = page.getByText("Diferenca, ekstrakti minus librat", { exact: true }).locator("..");
  await expect(difference).toContainText(/(^|[^\d])0,00/);

  // The invoice is paid on Shitjet.
  await page.goto("/sales");
  await expect(page.getByRole("listitem").filter({ hasText: number })).toContainText("E paguar");
});
