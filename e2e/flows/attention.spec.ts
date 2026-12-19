import { randomBytes } from "node:crypto";
import { kosovoToday } from "../environment";
import { expect, test } from "../fixtures";
import { finishDocument } from "../worker";

/** A one-page PDF, different on every run, as the same file twice in one company is refused. */
function smallPdf(text: string) {
  const stream = `BT /F1 12 Tf 40 760 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const at = body.length;
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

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
});
