import { createClient } from "@supabase/supabase-js";
import { API_URL, APP_URL, ROLE_EMAILS } from "../../environment";
import { expect, test } from "../../fixtures";

async function companyAdmin() {
  const key = process.env.KONTIX_E2E_PUBLISHABLE_KEY;
  const password = process.env.KONTIX_E2E_ROLE_PASSWORD;
  if (!key || !password) throw new Error("The local role fixtures were not prepared.");
  const db = createClient(API_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await db.auth.signInWithPassword({ email: ROLE_EMAILS.companyAdmin, password });
  expect(error).toBeNull();
  return db;
}

type Admin = Awaited<ReturnType<typeof companyAdmin>>;

async function arberiaId(db: Admin) {
  const { data, error } = await db.from("companies").select("id").eq("nui", "300123456").single();
  if (error) throw error;
  return data.id as string;
}

async function requestDocument(db: Admin, companyId: string, note: string) {
  const { data, error } = await db.rpc("request_document", { p_company_id: companyId, p_kind: "bank_statement", p_note: note });
  if (error) throw error;
  return data as string;
}

async function sendReport(db: Admin, companyId: string, note: string) {
  const { data: period, error } = await db.from("periods").select("id,status").eq("company_id", companyId)
    .order("year").order("month").limit(1).single();
  if (error) throw error;
  if (period.status === "open") {
    const { error } = await db.rpc("seal_period", { p_period_id: period.id, p_reason: "Month reviewed" });
    expect(error).toBeNull();
  }
  const { error: sent } = await db.rpc("send_month_report", { p_period_id: period.id, p_note: note });
  expect(sent).toBeNull();
}

test("A14 · the month strip", async ({ page, context, kontix }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await kontix.signIn("owner");
  await context.addCookies([{ name: "kontix-business-period", value: "2026-10", url: APP_URL }]);
  await page.goto("/summary");
  const strip = page.getByRole("region", { name: "Muajt e vitit 2026" });
  const months = ["janar", "shkurt", "mars", "prill", "maj", "qershor", "korrik", "gusht", "shtator", "tetor", "nëntor", "dhjetor"];
  await expect(strip.getByRole("listitem")).toHaveText(months.map((month) =>
    new RegExp(`${month} 2026\\s*(E hapur|Mbyllur nga kontabilisti më \\d{2}\\.\\d{2}\\.\\d{4})`, "i")));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("A14 · reports from the accountant", async ({ page, kontix }) => {
  test.fixme(true, "Waits for PR #310 (client_month_reports)");
  const db = await companyAdmin();
  const note = "Raporti i janarit u kontrollua.";
  await sendReport(db, await arberiaId(db), note);
  await kontix.signIn("owner");
  await page.goto("/summary");
  const reports = page.getByRole("region", { name: "Raportet nga kontabilisti" });
  await expect(reports.getByText(note)).toBeVisible();
  await reports.getByRole("link", { name: "Të gjitha" }).click();
  await expect(page).toHaveURL(/\/reports\?tab=sent$/);
  await expect(page.getByRole("link", { name: "Nga kontabilisti" })).toHaveAttribute("aria-current", "page");
  const row = reports.getByRole("listitem").filter({ hasText: note });
  await expect(row).toContainText(/janar 2026.*E2E companyAdmin/i);
  await expect(row).toContainText("PDF-ja po përgatitet.");
});

test("A9 · the CEO fulfils a document request", async ({ page, kontix }) => {
  test.fixme(true, "Waits for PR #274 (document_requests)");
  const db = await companyAdmin();
  const note = "Na dërgoni ekstraktin e nëntorit.";
  const id = await requestDocument(db, await arberiaId(db), note);
  const { error } = await db.rpc("remind_request", { p_request_id: id });
  expect(error).toBeNull();
  await kontix.signIn("owner");
  await page.goto("/send-documents");
  const row = page.getByRole("listitem").filter({ hasText: note });
  await expect(row).toContainText(/Ekstrakt bankar.*Kërkuar më.*Kujtuar për herë të fundit më/i);
  await row.getByText("Dërgo dokumentin", { exact: true }).click();
  const chooser = page.waitForEvent("filechooser");
  await row.getByRole("button", { name: "Zgjidhni skedarin" }).click();
  await (await chooser).setFiles({
    name: "ekstrakti.png", mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9ZkAAAAASUVORK5CYII=", "base64"),
  });
  await expect(row.getByText("E plotësuar", { exact: true })).toBeVisible();
  await expect(row.getByText("Dërgo dokumentin")).toHaveCount(0);
  await page.reload();
  await expect(row.getByText("E plotësuar", { exact: true })).toBeVisible();
});

test("A16 · CEO A never sees B’s reports or requests", async ({ page, kontix }) => {
  test.fixme(true, "Waits for PR #310 (client_month_reports) and #274 (document_requests)");
  const db = await companyAdmin();
  const { data: companyId, error } = await db.rpc("create_company", { p_name: "Client B", p_year: 2026 });
  expect(error).toBeNull();
  await requestDocument(db, companyId, "Ekstrakti privat i klientit B");
  await sendReport(db, companyId, "Raporti privat i klientit B");
  await kontix.signIn("owner");
  for (const path of ["/summary", "/reports?tab=sent", "/send-documents"]) {
    await page.goto(path);
    await expect(page.getByRole("region", { name: path === "/send-documents"
      ? "Kërkesat nga kontabilisti" : "Raportet nga kontabilisti" })).toBeVisible();
    await expect(page.getByText(/privat i klientit B/)).toHaveCount(0);
  }
});
