import { randomBytes } from "node:crypto";
import { expect, test } from "../../fixtures";
import { finishDocument, smallPdf } from "../../worker";

// A8 (#181): the freelance accountant approves on Për miratim. The company admin uploads two documents
// through "Fotografo faturën"; e2e/worker.ts does only the AI job's part (one safe draft, one that needs a
// decision), as CI starts no AI service. The rest goes through the screens as the accountant.
test("A8 · Për miratim: approve a safe draft with undo, open the other side by side, ask the owner, then Jo", async ({ page, kontix }) => {
  const run = randomBytes(4).toString("hex");
  const today = new Date().toISOString().slice(0, 10);
  const files = { safe: `a8-safe-${run}.pdf`, decide: `a8-decide-${run}.pdf` };

  await kontix.signIn("companyAdmin");
  for (const name of Object.values(files)) {
    // A fresh page for each, so "U dërgua." is this upload's.
    await page.goto("/business-summary");
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Fotografo faturën" }).click();
    await (await chooser).setFiles({ name, mimeType: "application/pdf", buffer: smallPdf(name) });
    await expect(page.getByText("U dërgua.")).toBeVisible();
  }
  // Totals no other flow uses, so each draft is found by its amount.
  finishDocument({ fileName: files.safe, documentNo: `A8-S-${run}`, date: today, grossCents: 3137, grp: "safe" });
  finishDocument({ fileName: files.decide, documentNo: `A8-D-${run}`, date: today, grossCents: 4218 });

  await page.context().clearCookies();
  await kontix.signIn("accountant");
  await page.goto("/approve");
  await expect(page.getByRole("heading", { name: "Për miratim", level: 1 })).toBeVisible();

  // "Mirato" waits 5 seconds: "Zhbëj" brings the draft back and nothing is posted.
  const safe = page.getByRole("listitem").filter({ hasText: "Metro Office Solutions" }).filter({ hasText: "31,37 €" });
  await safe.getByRole("button", { name: "Mirato", exact: true }).click();
  await expect(safe).toHaveCount(0);
  await expect(page.getByText("Postohen 1 regjistrime pas 5 sekondash.")).toBeVisible();
  await page.getByRole("button", { name: "Zhbëj" }).click();
  await expect(safe).toBeVisible();

  // Approved for real this time: posted once, and gone after a reload.
  await safe.getByRole("button", { name: "Mirato", exact: true }).click();
  await expect(page.getByText("U postuan 1 regjistrime.")).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect(safe).toHaveCount(0);

  // The draft that needs a decision opens next to its document; the owner is asked, then "Jo" rejects it.
  const decide = page.getByRole("listitem").filter({ hasText: /Metro Office Solutions · 42,18 €/ });
  await decide.getByRole("link", { name: "Hap", exact: true }).click();
  await expect(page).toHaveURL(/\/approve\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("link", { name: /Hap dokumentin \(PDF\)/ })).toBeVisible();
  await page.getByRole("button", { name: "Pyet pronarin" }).click();
  await page.getByRole("button", { name: "Dërgo pyetjen" }).click();
  await expect(page.getByText(/Pyetja iu dërgua pronarit/)).toBeVisible();
  await page.getByRole("button", { name: "Jo", exact: true }).click();
  await expect(page.getByText(/Ky draft nuk pret më miratim/)).toBeVisible();
});
