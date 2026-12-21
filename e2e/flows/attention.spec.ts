import { randomBytes } from "node:crypto";
import { kosovoToday } from "../environment";
import { expect, test } from "../fixtures";
import { finishDocument, smallPdf } from "../worker";

// S5, the F5 step of #218: a document photographed from Përmbledhja waits there as a question with
// Po / Ndrysho / Pse?, and "Po" removes it. Only the AI job's work (the draft) is done by e2e/worker.ts,
// as CI starts no AI service; the rest goes through the screens as the company admin.
test("S5 · a waiting draft shows on Përmbledhja with Po / Ndrysho / Pse?, and Po removes it", async ({ page, kontix }) => {
  await kontix.signIn("companyAdmin");
  const run = randomBytes(4).toString("hex");
  const documentNo = `E2E-S5-${run}`;
  const fileName = `fatura-${run}.pdf`;
  const today = kosovoToday();

  await page.goto("/business-summary");
  // Through the button, as a person would: the picker opens only once the page is ready for the file.
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Fotografo faturën" }).click();
  await (await chooser).setFiles({ name: fileName, mimeType: "application/pdf", buffer: smallPdf(documentNo) });
  await expect(page.getByText("U dërgua.")).toBeVisible();

  // A total no other flow uses, so the card is found by it: the card shows the supplier, the total and the date.
  finishDocument({ fileName, documentNo, date: today, grossCents: 2947 });
  await page.reload();
  const attention = page.getByRole("region", { name: /Kërkon vëmendjen/ });
  const card = attention.getByRole("listitem").filter({ hasText: /Metro Office Solutions · 29,47 €/ });
  await expect(card).toBeVisible();
  await expect(card.getByRole("button", { name: "Po", exact: true })).toBeVisible();
  await expect(card.getByText("Ndrysho", { exact: true })).toBeVisible();
  await expect(card.getByText("Pse?", { exact: true })).toBeVisible();

  await card.getByRole("button", { name: "Po", exact: true }).click();
  await expect(card).toHaveCount(0);
  // What was posted, in one line (#389).
  await expect(page.getByRole("status").filter({ hasText: "U regjistrua: Metro Office Solutions, 29,47 €" })).toBeVisible();
});
