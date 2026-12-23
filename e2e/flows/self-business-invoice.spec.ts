import { execFileSync } from "node:child_process";
import type { Page } from "@playwright/test";
import { kosovoToday } from "../environment";
import { expect, test } from "../fixtures";
import { toCents } from "../../src/lib/money";

type Line = { entry: string; source: string; code: string; debit: string; credit: string; nui: string | null };

// Read-only assertion against the disposable E2E database, after real authenticated screen actions.
// The database is created and guarded by global-setup.ts. No ledger entries are seeded here.
function ledger(): Line[] {
  const container = process.env.KONTIX_E2E_DB_CONTAINER;
  if (!container?.startsWith("supabase_db_kontix_e2e_")) throw new Error("S3 requires the isolated E2E database");
  const sql = `select coalesce(json_agg(json_build_object('entry', e.entry_no,'source', e.source,
    'code', a.code, 'debit', l.debit::text, 'credit', l.credit::text, 'nui', p.nui) order by e.seq,l.line_no),'[]')
    from public.journal_lines l join public.journal_entries e on e.id=l.entry_id
    join public.accounts a on a.id=l.account_id join public.companies c on c.id=l.company_id
    left join public.partners p on p.id=l.partner_id where c.nui='811000191'`;
  const rows = JSON.parse(execFileSync("docker", ["exec", container, "psql", "-U", "postgres", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8", windowsHide: true })) as Line[];
  const byEntry = new Map<string,bigint>();
  for (const row of rows) byEntry.set(row.entry, (byEntry.get(row.entry) ?? BigInt(0)) + toCents(row.debit) - toCents(row.credit));
  expect([...byEntry.values()].every(value=>value===BigInt(0))).toBe(true);
  return rows;
}

async function collect(page: Page, number: string, value: string) {
  await page.getByRole("button", { name: "Arkëto faturën "+number }).click();
  await page.getByLabel("Shuma e arkëtuar").fill(value);
  await page.getByLabel("Shuma e arkëtuar").press("Tab");
  await page.getByRole("button", { name: "Regjistro arkëtimin" }).click();
}

test("S3 · partners, single 18% invoice, two payments and refusal of overpayment", async ({ page, context, kontix }) => {
  test.slow();
  await kontix.signUp("E2E Self Business");
  await kontix.createCompany({ name: "E2E S3 SH.P.K.", nui: "811000191", vatRegistered: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/partners");
  await page.getByLabel("Emri", { exact: true }).fill("E2E Klient SH.P.K.");
  await page.getByLabel("NUI (opsional)").fill("811000003");
  await page.getByRole("button", { name: "Ruaj partnerin" }).click();
  await expect(page.getByText("Partneri u ruajt.")).toBeVisible();
  await page.getByLabel("Emri", { exact: true }).fill("Dublikatë");
  await page.getByLabel("NUI (opsional)").fill("811000003");
  await page.getByRole("button", { name: "Ruaj partnerin" }).click();
  await expect(page.getByRole("region", { name: "Shto partner" }).getByRole("alert")).toContainText("Ky NUI përdoret tashmë");
  await page.getByLabel("Emri", { exact: true }).fill("E2E pa NUI");
  await page.getByLabel("NUI (opsional)").fill("");
  await page.getByRole("button", { name: "Ruaj partnerin" }).click();
  await expect(page.getByText("Partneri u ruajt.")).toBeVisible();
  await page.getByRole("link", {name:"Ndrysho: E2E pa NUI"}).click();
  await expect(page.getByLabel("Emri", {exact:true})).toHaveValue("E2E pa NUI");
  await page.getByLabel("Emri", {exact:true}).fill("E2E pa NUI - edit");
  await page.getByRole("button", {name:"Ruaj partnerin"}).click();
  await expect(page.getByText("Partneri u ruajt.")).toBeVisible();
  expect(ledger()).toEqual([]);

  await page.goto("/sales/issue");
  await page.getByLabel("Klienti").selectOption({ label: "E2E Klient SH.P.K." });
  await page.getByLabel("Çka shite?").selectOption({ label: "Shitje produktesh" });
  await page.getByLabel("Përshkrimi").fill("E2E S3");
  await page.getByLabel("Sasia").fill("2,5");
  await page.getByLabel("Çmimi pa TVSH").fill("400,00");
  await page.getByLabel("Çmimi pa TVSH").press("Tab");
  await page.getByRole("button", { name: "Lësho", exact: true }).click({ clickCount: 2 });
  const number = "SH-"+kosovoToday().slice(0,4)+"-0001";
  await expect(page.getByText(new RegExp("U lëshua fatura "+number))).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const posted=ledger();
  expect(posted).toHaveLength(3);
  expect(posted).toEqual(expect.arrayContaining([
    expect.objectContaining({source:"invoice",code:"2410",debit:"1180.00",credit:"0.00",nui:"811000003"}),
    expect.objectContaining({source:"invoice",code:"7010",debit:"0.00",credit:"1000.00"}),
    expect.objectContaining({source:"invoice",code:"4720",debit:"0.00",credit:"180.00"}),
  ]));

  await page.goto("/sales");
  const row=page.getByRole("listitem").filter({hasText:number});
  await collect(page,number,"500,00");
  await expect(row).toContainText("Paguar pjesërisht");
  await expect(row).toContainText("680,00");
  expect(ledger()).toEqual(expect.arrayContaining([
    expect.objectContaining({source:"payment",code:"2610",debit:"500.00",credit:"0.00"}),
    expect.objectContaining({source:"payment",code:"2410",debit:"0.00",credit:"500.00",nui:"811000003"}),
  ]));

  const stale=await context.newPage();
  await stale.goto("/sales");
  await stale.getByRole("button",{name:"Arkëto faturën "+number}).click();
  await stale.getByLabel("Shuma e arkëtuar").fill("1,00");
  await stale.getByLabel("Shuma e arkëtuar").press("Tab");
  await collect(page,number,"680,00");
  await expect(row).toContainText("E paguar");
  const paid=ledger();
  expect(paid).toHaveLength(7);
  expect(paid).toEqual(expect.arrayContaining([
    expect.objectContaining({source:"payment",code:"2610",debit:"680.00",credit:"0.00"}),
    expect.objectContaining({source:"payment",code:"2410",debit:"0.00",credit:"680.00",nui:"811000003"}),
  ]));
  await stale.getByRole("button",{name:"Regjistro arkëtimin"}).click();
  await expect(stale.getByText("Kjo faturë është paguar tashmë.")).toBeVisible();
  expect(ledger()).toEqual(paid);
  await stale.close();
});

