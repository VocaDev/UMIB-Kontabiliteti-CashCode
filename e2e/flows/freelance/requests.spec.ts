import { expect, test } from "../../fixtures";
import { smallPdf } from "../../worker";

test("A9 · the accountant requests, reminds, and sees the owner's uploaded document", async ({ page, context, kontix }) => {
  test.slow();
  const note = "A9 · Ekstrakti i nëntorit";
  await kontix.signIn("accountant");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/documents");
  const create = page.locator("form").filter({ has: page.getByLabel("Lloji i dokumentit") });
  const year = new Date().getFullYear();
  await create.getByLabel("Lloji i dokumentit").selectOption("bank_statement");
  await create.getByLabel("Muaji").fill(year + "-11");
  await create.getByLabel("Afati").fill(year + "-12-31");
  await create.getByLabel("Shënim").fill(note);
  await create.getByRole("button", { name: "Kërko dokument" }).click();
  const request = page.getByRole("listitem").filter({ hasText: note });
  await expect(request).toBeVisible();
  await request.getByRole("button", { name: "Kujto", exact: true }).click();
  await expect(request).toContainText("Kujtuar për herë të fundit");
  await context.clearCookies();
  // Who keeps the company's own books sees it on Dokumentet too (#330).
  await kontix.signIn("companyAdmin");
  await page.goto("/business-documents");
  await expect(page.getByRole("region", { name: /Kërkesat nga kontabilisti/ }).getByRole("listitem").filter({ hasText: note })).toContainText("Dërgo dokumentin");
  await context.clearCookies();
  await kontix.signIn("owner");
  await page.goto("/send-documents");
  const ownerRequest = page.getByRole("listitem").filter({ hasText: note });
  await expect(ownerRequest).toBeVisible();
  await ownerRequest.getByText("Dërgo dokumentin", { exact: true }).click();
  const chooser = page.waitForEvent("filechooser");
  await ownerRequest.getByRole("button", { name: "Zgjidhni skedarin" }).click();
  await (await chooser).setFiles({ name: "a9-bank-statement.pdf", mimeType: "application/pdf",
    buffer: smallPdf("A9 accountant request - bank statement November") });
  await expect(ownerRequest).toContainText("E plotësuar");
  await context.clearCookies();
  await kontix.signIn("accountant");
  await page.goto("/documents");
  await expect(page.getByText("a9-bank-statement.pdf", { exact: true })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: note })).toContainText("E plotësuar");
  // Cancellation is persisted; the cancelled request disappears from both role views.
  const cancelledNote = "A9 · Kërkesa e anuluar";
  await create.getByLabel("Lloji i dokumentit").selectOption("receipt");
  await create.getByLabel("Muaji").fill(year + "-11");
  await create.getByLabel("Afati").fill(year + "-12-31");
  await create.getByLabel("Shënim").fill(cancelledNote);
  await create.getByRole("button", { name: "Kërko dokument" }).click();
  const cancelled = page.getByRole("listitem").filter({ hasText: cancelledNote });
  await expect(cancelled).toBeVisible();
  await cancelled.getByRole("button", { name: "Anulo", exact: true }).click();
  await expect(cancelled).toHaveCount(0);
  await page.reload();
  await expect(cancelled).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await context.clearCookies();
  await kontix.signIn("owner");
  await page.goto("/send-documents");
  await expect(page.getByText(cancelledNote)).toHaveCount(0);
});

