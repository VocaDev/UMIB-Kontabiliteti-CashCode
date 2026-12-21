import { randomBytes } from "node:crypto";
import type { Locator } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { API_URL, APP_URL, ROLE_EMAILS } from "../../environment";
import { expect, test } from "../../fixtures";

async function companyAdmin() {
  const key = process.env.KONTIX_E2E_PUBLISHABLE_KEY;
  const password = process.env.KONTIX_E2E_ROLE_PASSWORD;
  if (!key || !password) throw new Error("The local role fixtures were not prepared.");
  const db = createClient(API_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await db.auth.signInWithPassword({ email: ROLE_EMAILS.companyAdmin, password });
  if (error) throw error;
  const { data: company, error: companyError } = await db.from("companies").select("id")
    .eq("nui", "300123456").single();
  if (companyError) throw companyError;
  return { db, companyId: company.id };
}

async function requestDocument(db: Awaited<ReturnType<typeof companyAdmin>>["db"], companyId: string, note: string) {
  const { data, error } = await db.rpc("request_document", {
    p_company_id: companyId, p_kind: "bank_statement", p_note: note,
  });
  if (error) throw error;
  if (typeof data !== "string") throw new Error("The document request did not return an id.");
  return data;
}

async function metric(row: Locator, labelPrefix: "Kërkesa të hapura" | "Draftet për miratim") {
  const label = await row.getByLabel(new RegExp(`^${labelPrefix}: [0-9]+$`)).getAttribute("aria-label");
  if (!label) throw new Error(`Missing metric: ${labelPrefix}`);
  const count = Number(label.slice(label.lastIndexOf(": ") + 2));
  if (!Number.isInteger(count)) throw new Error("The client row has an invalid count.");
  return count;
}

test("A15 · workload counts update after A8 and A9, and client books open", async ({ page, context, kontix }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { db, companyId } = await companyAdmin();
  const note = `A15 workload ${randomBytes(6).toString("hex")}`;
  let requestId: string | null = null;

  try {
    await kontix.signIn("companyAdmin");
    await context.addCookies([
      { name: "kontix-lang", value: "sq", url: APP_URL },
      { name: "kontix-mode", value: "firm", url: APP_URL },
    ]);
    await page.goto("/clients");
    const row = page.getByRole("listitem").filter({ hasText: "300123456" });
    await expect(row).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const search = page.getByRole("main").getByRole("searchbox");
    await search.fill("no-such-client-a15");
    await expect(page.getByText("Klientë të shfaqur: 0.", { exact: true })).toBeVisible();
    await expect(row).toHaveCount(0);
    await search.fill("300123456");
    await expect(page.getByText("Klientë të shfaqur: 1.", { exact: true })).toBeVisible();
    await expect(row).toHaveCount(1);
    await search.clear();
    const drafts = await metric(row, "Draftet për miratim");
    const { data: draftId, error } = await db.rpc("save_draft", {
      p_draft: { company_id: companyId, entry_date: new Date().toISOString().slice(0, 10), description: note, lines: [] },
    });
    if (error) throw error;
    try {
      await page.reload();
      expect(await metric(row, "Draftet për miratim")).toBe(drafts + 1);
    } finally {
      const { error: rejectError } = await db.rpc("reject_draft", { p_draft_id: draftId });
      if (rejectError) throw rejectError;
    }
    await page.reload();
    expect(await metric(row, "Draftet për miratim")).toBe(drafts);
    const before = await metric(row, "Kërkesa të hapura");

    requestId = await requestDocument(db, companyId, note);
    await page.reload();
    const afterRequest = await metric(row, "Kërkesa të hapura");
    expect(afterRequest).toBe(before + 1);

    await context.clearCookies();
    await context.addCookies([{ name: "kontix-lang", value: "sq", url: APP_URL }]);
    await kontix.signIn("owner");
    await page.goto("/send-documents");
    const request = page.getByRole("listitem").filter({ hasText: note });
    await expect(request).toContainText(/Ekstrakt bankar.*Kërkuar më/i);
    await request.getByText("Dërgo dokumentin", { exact: true }).click();
    const chooser = page.waitForEvent("filechooser");
    await request.getByRole("button", { name: "Zgjidhni skedarin" }).click();
    await (await chooser).setFiles({
      name: "ekstrakti.png",
      mimeType: "image/png",
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==", "base64"),
    });
    await expect(request.getByText("E plotësuar", { exact: true })).toBeVisible();

    await context.clearCookies();
    await kontix.signIn("companyAdmin");
    await context.addCookies([
      { name: "kontix-lang", value: "sq", url: APP_URL },
      { name: "kontix-mode", value: "firm", url: APP_URL },
    ]);
    await page.goto("/clients");
    const updatedRow = page.getByRole("listitem").filter({ hasText: "300123456" });
    await expect(updatedRow).toHaveCount(1);
    await expect.poll(() => metric(updatedRow, "Kërkesa të hapura")).toBe(before);
    await updatedRow.getByRole("button", { name: "Hap librat" }).click();
    await expect(page).toHaveURL(/\/today$/);
  } finally {
    if (requestId) {
      const { data: request, error } = await db.from("document_requests").select("status")
        .eq("id", requestId).maybeSingle();
      if (error) throw error;
      if (request?.status === "open") {
        const { error: cancelError } = await db.rpc("cancel_request", { p_request_id: requestId });
        if (cancelError) throw cancelError;
      }
    }
  }
});
