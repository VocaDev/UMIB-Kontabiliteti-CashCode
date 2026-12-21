import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import { kosovoToday } from "../environment";
import { expect, test } from "../fixtures";
import { failDocument, finishDocument, smallPdf } from "../worker";

// #389: a document the AI couldn't read is no dead end, and the owner answers a question in words. e2e/worker.ts
// does only the AI job's part, as CI starts no AI service; the rest goes through the screens. On a phone.
test.use({ viewport: { width: 390, height: 844 } });

async function upload(page: Page, name: string, buffer: Buffer) {
  await page.goto("/business-summary");
  // Through the button, as a person would: the picker opens only once the page is ready for the file.
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Fotografo faturën" }).click();
  await (await chooser).setFiles({ name, mimeType: "application/pdf", buffer });
  await expect(page.getByText("U dërgua.")).toBeVisible();
}
const noSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

test("a failed document says why, is tried again, isn't a duplicate, and is typed by hand", async ({ page, kontix }) => {
  const run = randomBytes(4).toString("hex");
  const fileName = `e2e-389-${run}.pdf`;
  const file = smallPdf(fileName);
  await kontix.signIn("companyAdmin");
  await upload(page, fileName, file);
  failDocument({ fileName, errorCode: "pdf_encrypted" });

  await page.goto("/business-documents");
  const row = page.getByRole("listitem").filter({ hasText: fileName });
  await expect(row).toContainText("Nuk u lexua");
  await expect(row).toContainText("PDF-ja është e mbyllur me fjalëkalim.");
  await noSidewaysScroll(page);
  await row.getByRole("button", { name: "Provo përsëri" }).click();
  await expect(row.getByText("Nuk u lexua")).toHaveCount(0);

  // It fails again. The same file sent once more isn't "uploaded already": the document is read again, still one row.
  failDocument({ fileName, errorCode: "refused" });
  await upload(page, fileName, file);
  failDocument({ fileName, errorCode: "refused" });
  await page.goto("/business-documents");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("AI-ja nuk e kuptoi çka shkruan në dokument.");

  await row.getByRole("link", { name: "Shkruaje vetë" }).click();
  await expect(page).toHaveURL(/\/expenses\/new\?document=/);
  await expect(page.getByText(fileName)).toBeVisible();
  await page.getByLabel("Çka bleve?").selectOption({ label: "Materiale zyre" });
  const amount = page.getByLabel("Sa kushtoi?");
  await amount.fill("11,80");
  await amount.press("Tab");
  await page.getByText("Para në dorë", { exact: true }).click();
  // With deductible VAT the supplier is required (#387).
  await page.getByRole("button", { name: "+ Furnitor i ri" }).click();
  await page.getByLabel("Emri i furnitorit").fill(`Furnitori ${run}`);
  await page.getByRole("button", { name: "Shto furnitorin" }).click();
  await expect(page.getByLabel("Emri i furnitorit")).toHaveCount(0);
  await page.getByRole("button", { name: "Regjistro", exact: true }).click();
  await expect(page.getByText(/U regjistrua: Materiale zyre, 11,80 €/)).toBeVisible();
  await page.goto("/business-documents");
  await expect(row).toBeVisible();
  await expect(row.getByRole("button", { name: "Provo përsëri" })).toHaveCount(0);
});

test("the accountant asks about a draft, the CEO answers in words, the accountant reads it on the draft", async ({ page, context, kontix }) => {
  const run = randomBytes(4).toString("hex");
  const fileName = `e2e-389-pyetje-${run}.pdf`;
  const cents = 4000 + (parseInt(run, 16) % 900);
  const question = `Për çka ishte kjo faturë? ${run}`;
  const answer = `Tavolina për zyrën ${run}`;
  await kontix.signIn("companyAdmin");
  await upload(page, fileName, smallPdf(fileName));
  finishDocument({ fileName, documentNo: `E2E-389-${run}`, date: kosovoToday(), grossCents: cents });

  await context.clearCookies();
  await kontix.signIn("accountant");
  await page.goto("/approve");
  const euro = `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, "0")} €`;
  await page.getByRole("listitem").filter({ hasText: `Metro Office Solutions · ${euro}` }).first()
    .getByRole("link", { name: "Hap", exact: true }).click();
  await expect(page).toHaveURL(/\/approve\/[0-9a-f-]{36}$/);
  const draftUrl = page.url();
  await page.getByRole("button", { name: "Pyet pronarin" }).click();
  await page.getByLabel("Pyetja për pronarin").fill(question);
  await page.getByRole("button", { name: "Dërgo pyetjen" }).click();
  await expect(page.getByText("Pret përgjigjen e pronarit.")).toBeVisible();

  await context.clearCookies();
  await kontix.signIn("owner");
  await page.goto("/summary");
  const asked = page.getByRole("region", { name: /pyetje për ju/ }).getByRole("listitem").filter({ hasText: question });
  await asked.getByLabel("Përgjigjja juaj").fill(answer);
  await noSidewaysScroll(page);
  await asked.getByRole("button", { name: "Dërgo përgjigjen" }).click();
  await expect(asked).toHaveCount(0);

  await context.clearCookies();
  await kontix.signIn("accountant");
  await page.goto(draftUrl);
  await expect(page.getByText(`Përgjigjja: ${answer}`)).toBeVisible();
  await expect(page.getByText("Pret përgjigjen e pronarit.")).toHaveCount(0);
});
