import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { API_URL, kosovoToday, ROLE_EMAILS } from "../environment";
import { expect, test } from "../fixtures";

// #388: a draft that an older form left behind is listed on Muaji, "Rregullo" leads to it, and "Hiqe" removes it
// after one question. On a phone. Only the leftover itself is made through the database, as no form makes one now.
test.use({ viewport: { width: 390, height: 844 } });

async function leaveDraft(description: string) {
  const key = process.env.KONTIX_E2E_PUBLISHABLE_KEY;
  const password = process.env.KONTIX_E2E_ROLE_PASSWORD;
  if (!key || !password) throw new Error("The local role fixtures were not prepared.");
  const db = createClient(API_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await db.auth.signInWithPassword({ email: ROLE_EMAILS.companyAdmin, password })).error).toBeNull();
  const { data: company } = await db.from("companies").select("id").eq("nui", "300123456").single();
  const { data: accounts } = await db.from("accounts").select("id,code").eq("company_id", company!.id).in("code", ["6600", "2650"]);
  const id = (code: string) => accounts!.find((account) => account.code === code)!.id;
  const saved = await db.rpc("save_draft", { p_draft: { company_id: company!.id, entry_date: kosovoToday(), description, source: "manual",
    lines: [{ account_id: id("6600"), debit: "12.34", credit: "0" }, { account_id: id("2650"), debit: "0", credit: "12.34" }] } });
  expect(saved.error).toBeNull();
}

test("a leftover draft is seen and removed from Muaji", async ({ page, kontix }) => {
  const description = `E2E #388 ${randomBytes(4).toString("hex")}`;
  await leaveDraft(description);
  await kontix.signIn("companyAdmin");
  await page.goto("/month");
  await page.getByRole("listitem").filter({ hasText: /Drafte regjistrimesh ende të hapura/ }).getByRole("link", { name: "Rregullo" }).click();
  await expect(page).toHaveURL(/#open-drafts$/);
  const row = page.getByRole("region", { name: /Drafte të hapura/ }).getByRole("listitem").filter({ hasText: description });
  await expect(row).toContainText("12,34 €");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await row.getByRole("button", { name: `Hiqe: ${description}` }).click();
  await row.getByRole("button", { name: "Po, hiqe" }).click();
  await expect(row).toHaveCount(0);
});
