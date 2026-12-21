import { randomBytes } from "node:crypto";
import { expect, test } from "../../fixtures";
import { finishDocument, smallPdf } from "../../worker";

// A8 (#181): the freelance accountant approves on Për miratim. The company admin uploads the documents
// through "Fotografo faturën"; e2e/worker.ts does only the AI job's part, as CI starts no AI service. The
// rest goes through the screens.
//
// A draft stays "safe" only for a known supplier (the database turns it into "decide" before the 3rd
// posted bill of that supplier) and goes in "Mirato të sigurtat" only without a warning (no NUI is one).
// So the admin gives Metro its NUI, and the accountant posts 3 of its bills with "Po" first.
const euro = (cents: number) => `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, "0")} €`;

test("A8 · Për miratim: approve a safe draft with undo, open the other side by side, ask the owner, then Jo", async ({ page, kontix }) => {
  test.slow();
  const run = randomBytes(4).toString("hex");
  const today = new Date().toISOString().slice(0, 10);
  // Amounts of this run only, so each draft is found by its amount, also on a retry.
  const base = 2000 + (parseInt(run, 16) % 900);
  const history = [0, 1, 2].map((n) => ({ file: `a8-history-${n}-${run}.pdf`, no: `A8-H${n}-${run}`, cents: base + n * 7 }));
  const safeDoc = { file: `a8-safe-${run}.pdf`, no: `A8-S-${run}`, cents: base + 1100 };
  const decideDoc = { file: `a8-decide-${run}.pdf`, no: `A8-D-${run}`, cents: base + 2200 };

  await kontix.signIn("companyAdmin");
  await page.goto("/partners");
  await page.getByRole("link", { name: "Ndrysho: Metro Office Solutions" }).click();
  // The "Shto partner" form has the same fields: wait for Metro's own before filling it.
  await expect(page.getByRole("heading", { name: "Ndrysho partnerin" })).toBeVisible();
  await expect(page.getByLabel("Emri")).toHaveValue("Metro Office Solutions");
  await page.getByLabel("NUI (opsional)").fill("811811811");
  await page.getByRole("button", { name: "Ruaj partnerin" }).click();
  await expect(page.getByText("Partneri u ruajt.")).toBeVisible();
  await page.goto("/partners");
  await expect(page.getByRole("listitem").filter({ hasText: "Metro Office Solutions" }).getByText(/811811811/)).toBeVisible();

  for (const doc of [...history, safeDoc, decideDoc]) {
    // A fresh page for each, so "U dërgua." is this upload's.
    await page.goto("/business-summary");
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Fotografo faturën" }).click();
    await (await chooser).setFiles({ name: doc.file, mimeType: "application/pdf", buffer: smallPdf(doc.file) });
    await expect(page.getByText("U dërgua.")).toBeVisible();
  }
  for (const doc of [...history, decideDoc]) {
    finishDocument({ fileName: doc.file, documentNo: doc.no, date: today, grossCents: doc.cents });
  }

  await page.context().clearCookies();
  await kontix.signIn("accountant");
  await page.goto("/approve");
  await expect(page.getByRole("heading", { name: "Për miratim", level: 1 })).toBeVisible();
  const card = (cents: number) => page.getByRole("listitem").filter({ hasText: `Metro Office Solutions · ${euro(cents)}` }).first();
  for (const doc of history) {
    await card(doc.cents).getByRole("button", { name: "Po", exact: true }).click();
    await expect(card(doc.cents)).toHaveCount(0);
  }

  // Metro has 3 posted bills and a NUI now: the AI's "safe" stands.
  finishDocument({ fileName: safeDoc.file, documentNo: safeDoc.no, date: today, grossCents: safeDoc.cents, grp: "safe" });
  await page.reload();

  // "Mirato" waits 5 seconds: "Zhbëj" brings the draft back and nothing is posted.
  // The safe row is the one with "Mirato": once posted, the amount shows again in the other Metro card's history.
  const safe = page.getByRole("listitem").filter({ hasText: euro(safeDoc.cents) })
    .filter({ has: page.getByRole("button", { name: "Mirato", exact: true }) });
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
  // Proof that it was posted: the other Metro card lists it in the supplier's history, under "Pse?".
  await card(decideDoc.cents).getByText("Pse?", { exact: true }).click();
  await expect(card(decideDoc.cents).getByText(new RegExp(euro(safeDoc.cents)))).toBeVisible();

  // The draft that needs a decision opens next to its document; the owner is asked, then "Jo" rejects it.
  const decide = card(decideDoc.cents);
  await decide.getByRole("link", { name: "Hap", exact: true }).click();
  await expect(page).toHaveURL(/\/approve\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("link", { name: /Hap dokumentin \(PDF\)/ })).toBeVisible();
  await page.getByRole("button", { name: "Pyet pronarin" }).click();
  await page.getByRole("button", { name: "Dërgo pyetjen" }).click();
  await expect(page.getByText(/Pyetja iu dërgua pronarit/)).toBeVisible();
  // The question shows on the draft, which keeps waiting (#389). "Jo" asks once before it rejects.
  await expect(page.getByText("Pret përgjigjen e pronarit.")).toBeVisible();
  await page.getByRole("button", { name: "Jo", exact: true }).click();
  await expect(page.getByText("Ta refuzoj?", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Refuzoje", exact: true }).click();
  await expect(page.getByText(/Ky draft nuk pret më miratim/)).toBeVisible();
});
