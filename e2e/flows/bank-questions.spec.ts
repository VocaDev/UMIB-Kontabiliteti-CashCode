import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { API_URL, ROLE_EMAILS } from "../environment";
import { expect, test } from "../fixtures";

// #355: the accountant asks the client about a bank line, the CEO answers on Përmbledhja, and the
// accountant sees the answer on the line. On a phone. Only the line itself is added through the database.
test.use({ viewport: { width: 390, height: 844 } });

/** A bank line typed by hand for Arberia Tech, on its first bank account (added here when no flow did yet). */
async function addBankLine(text: string) {
  const key = process.env.KONTIX_E2E_PUBLISHABLE_KEY;
  const password = process.env.KONTIX_E2E_ROLE_PASSWORD;
  if (!key || !password) throw new Error("The local role fixtures were not prepared.");
  const db = createClient(API_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await db.auth.signInWithPassword({ email: ROLE_EMAILS.companyAdmin, password })).error).toBeNull();
  const { data: company, error } = await db.from("companies").select("id").eq("nui", "300123456").single();
  if (error) throw error;
  const bank = () => db.from("bank_accounts").select("id").eq("company_id", company.id).order("created_at").limit(1).maybeSingle();
  if (!(await bank()).data) {
    const { data: account } = await db.from("accounts").select("id").eq("company_id", company.id).eq("code", "2610").single();
    const added = await db.from("bank_accounts").insert({ company_id: company.id, account_id: account!.id, bank_name: "E2E Banka" });
    expect(added.error).toBeNull();
  }
  const line = await db.rpc("add_bank_line", {
    p_bank_account_id: (await bank()).data!.id, p_date: new Date().toISOString().slice(0, 10), p_amount: -7.31, p_text: text,
  });
  expect(line.error).toBeNull();
}

async function expectNoSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
}

test("the accountant asks about a bank line, the CEO answers, the accountant sees the answer", async ({ page, context, kontix }) => {
  const run = randomBytes(4).toString("hex");
  const text = `E2E #355 ${run}`;
  const question = `Për çfarë ishte kjo pagesë? ${run}`;
  const answer = `Qiraja e zyrës ${run}`;
  await addBankLine(text);

  await kontix.signIn("accountant");
  await page.goto("/business-bank");
  const line = page.getByRole("listitem").filter({ hasText: text });
  await line.getByText("Pyet klientin", { exact: true }).click();
  await line.getByLabel("Pyetja për klientin").fill(question);
  await expectNoSidewaysScroll(page);
  await line.getByRole("button", { name: "Dërgo pyetjen" }).click();
  await expect(line.getByText("Pret përgjigje", { exact: true })).toBeVisible();
  await expect(line).toContainText(question);

  await context.clearCookies();
  await kontix.signIn("owner");
  await page.goto("/summary");
  const asked = page.getByRole("region", { name: /pyetje për ju/ }).getByRole("listitem").filter({ hasText: question });
  await expect(asked).toContainText(text);
  await asked.getByLabel("Përgjigjja juaj").fill(answer);
  await expectNoSidewaysScroll(page);
  await asked.getByRole("button", { name: "Dërgo përgjigjen" }).click();
  await expect(asked).toHaveCount(0);

  await context.clearCookies();
  await kontix.signIn("accountant");
  await page.goto("/business-bank");
  await expect(line).toContainText(`Përgjigjja: ${answer}`);
  await expect(line.getByText("Pret përgjigje", { exact: true })).toHaveCount(0);
});
