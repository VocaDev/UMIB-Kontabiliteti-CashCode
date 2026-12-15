import { describe, expect, it, vi } from "vitest";
import { getOwnerBankQuestions } from "../bank/owner-queries";
import { getOwnerInvoices } from "../invoices/owner-queries";
import type { PeriodContext } from "../periods/queries";
import { getOwnerAccountCard, getOwnerDrafts, getOwnerRecentEntries, getOwnerTrend } from "./owner-queries";

type Fixtures = Record<string, object[]>;
type Role = "owner" | "admin";
const failure = { code: "unavailable" };

function fixture(role: Role, rows: Fixtures = {}, brokenTable?: string) {
  const calls: unknown[][] = [];
  const from = (table: string) => {
    let data = rows[table] ?? [];
    const query = {
      select: vi.fn((...args) => { calls.push([table, "select", ...args]); return query; }),
      eq: vi.fn((...args) => { calls.push([table, "eq", ...args]); return query; }),
      in: vi.fn((...args) => { calls.push([table, "in", ...args]); return query; }),
      gt: vi.fn((...args) => { calls.push([table, "gt", ...args]); return query; }),
      lte: vi.fn((...args) => { calls.push([table, "lte", ...args]); return query; }),
      order: vi.fn((...args) => { calls.push([table, "order", ...args]); return query; }),
      limit: vi.fn((count: number) => {
        calls.push([table, "limit", count]);
        data = data.slice(0, count);
        return Promise.resolve(response());
      }),
      range: vi.fn((start: number, end: number) => {
        calls.push([table, "range", start, end]);
        data = data.slice(start, end + 1);
        return query;
      }),
      overrideTypes: () => query,
      then: (resolve: (value: ReturnType<typeof response>) => unknown) => Promise.resolve(resolve(response())),
    };
    const response = () => ({ data: table === brokenTable ? null : data, error: table === brokenTable ? failure : null });
    return query;
  };
  const context = {
    db: { from }, company: { id: "company" }, role,
    period: { id: "month", year: 2028, month: 2, status: "open" },
  } as unknown as PeriodContext;
  return { context, calls };
}

describe.each(["owner", "admin"] as const)("CEO queries for %s membership", (role) => {
  it("reads six chronological periods of exact movements and keeps empty months", async () => {
    const { context, calls } = fixture(role, { account_balances: [
      { period_id: "month", accounts: { type: "expense" }, debit: "900719925474099.99", credit: "0.00" },
      { period_id: "month", accounts: { type: "revenue" }, debit: "0.01", credit: "0.02" },
    ] });
    context.periods = [context.period, ...Array.from({ length: 8 }, (_, index) => ({
      ...context.period, id: `p${index}`, year: 2027, month: index + 1,
    })), { ...context.period, id: "future", month: 3 }];
    const result = await getOwnerTrend(context);
    expect(result.map(({ period }) => period.id)).toEqual(["p3", "p4", "p5", "p6", "p7", "month"]);
    expect(result[0]).toMatchObject({ profit: BigInt(0), income: BigInt(0), expenses: BigInt(0) });
    expect(result.at(-1)).toMatchObject({ profit: BigInt("-90071992547409998"), income: BigInt(1) });
    expect(calls).toContainEqual(["account_balances", "eq", "company_id", "company"]);
    expect(calls).toContainEqual(["account_balances", "in", "period_id", result.map(({ period }) => period.id)]);
    expect(calls).toContainEqual(["account_balances", "select", expect.stringContaining("debit::text,credit::text")]);
    expect(calls.filter(([, action]) => action === "select")).toHaveLength(1);
  });

  it("reads company account lines for one period and carries the exact closing balance", async () => {
    const entry = { entry_date: "2028-02-05", entry_no: "RK-1", description: "Entry" };
    const { context, calls } = fixture(role, { journal_lines: [
      { id: "b", line_no: 1, debit: "0.00", credit: "1.00", journal_entries: { ...entry, seq: "90071992547409925" } },
      { id: "a", line_no: 1, debit: "900719925474099.99", credit: "0.00", journal_entries: { ...entry, seq: "90071992547409924" } },
    ] });
    const account = { id: "account", opening: BigInt(123), closing: BigInt("90071992547410022") };
    const result = await getOwnerAccountCard(context, account);
    expect(result[0]).toMatchObject({ ...entry, debit: BigInt("90071992547409999"), credit: BigInt(0) });
    expect(result.at(-1)?.running).toBe(account.closing);
    expect(calls).toEqual(expect.arrayContaining([
      ["journal_lines", "eq", "company_id", "company"], ["journal_lines", "eq", "account_id", "account"],
      ["journal_lines", "eq", "journal_entries.period_id", "month"],
      ["journal_lines", "select", expect.stringContaining("debit::text,credit::text")],
    ]));
  });

  it("handles empty trend and account results and propagates database errors", async () => {
    const account = { id: "account", opening: BigInt(0) };
    const { context } = fixture(role);
    context.periods = [context.period];
    await expect(getOwnerTrend(context)).resolves.toEqual([{ period: context.period, profit: BigInt(0), income: BigInt(0), expenses: BigInt(0) }]);
    await expect(getOwnerAccountCard(context, account)).resolves.toEqual([]);
    const broken = fixture(role, {}, "account_balances").context;
    broken.periods = [broken.period];
    await expect(getOwnerTrend(broken)).rejects.toEqual(failure);
    await expect(getOwnerAccountCard(fixture(role, {}, "journal_lines").context, account)).rejects.toEqual(failure);
  });
  it("reads only waiting bank lines for the company, across page boundaries", async () => {
    const bank_lines = Array.from({ length: 1001 }, (_, index) => ({ id: String(index), amount: "-3.27",
      bank_line_questions: [{ question: "Për çfarë ishte?", asked_by: "accountant" }, { question: "Older", asked_by: "accountant" }] }));
    const { context, calls } = fixture(role, { bank_lines });
    expect(await getOwnerBankQuestions(context)).toEqual(bank_lines.map(({ id }) => (
      { id, amount: BigInt(-327), question: "Për çfarë ishte?", askedBy: "accountant" })));
    expect(calls).toContainEqual(["bank_lines", "eq", "company_id", "company"]);
    expect(calls).toContainEqual(["bank_lines", "eq", "status", "waiting_owner"]);
    expect(calls).toContainEqual(["bank_lines", "select", expect.stringContaining("amount::text")]);
    expect(calls).toContainEqual(["bank_lines", "range", 1000, 1499]);
  });

  it("reads company drafts and sums debit lines exactly, leaving unknown amounts empty", async () => {
    const entry_drafts = [{ id: "d1", grp: "ask_owner" }, { id: "d2", grp: null }];
    const { context, calls } = fixture(role, { entry_drafts, entry_draft_lines: [
      { draft_id: "d1", debit: "900719925474099.99" }, { draft_id: "d1", debit: "0.02" },
    ] });
    expect(await getOwnerDrafts(context)).toEqual([
      { ...entry_drafts[0], total: BigInt("90071992547410001") }, { ...entry_drafts[1], total: null },
    ]);
    expect(calls).toEqual(expect.arrayContaining([
      ["entry_drafts", "eq", "company_id", "company"], ["entry_drafts", "eq", "status", "draft"],
      ["entry_draft_lines", "eq", "company_id", "company"], ["entry_draft_lines", "eq", "entry_drafts.status", "draft"],
      ["entry_draft_lines", "select", expect.stringContaining("debit::text")],
    ]));
  });

  it("limits posted entries to eight in the selected period and totals only their company lines", async () => {
    const { context, calls } = fixture(role, {
      journal_entries: [{ id: "j1" }], journal_lines: [{ entry_id: "j1", debit: "12.34" }, { entry_id: "j1", debit: "0.01" }],
    });
    expect(await getOwnerRecentEntries(context)).toEqual([{ id: "j1", total: BigInt(1235) }]);
    expect(calls).toEqual(expect.arrayContaining([
      ["journal_entries", "eq", "company_id", "company"], ["journal_entries", "eq", "period_id", "month"],
      ["journal_entries", "limit", 8], ["journal_lines", "eq", "company_id", "company"],
      ["journal_lines", "in", "entry_id", ["j1"]], ["journal_lines", "select", "entry_id,debit::text"],
    ]));
  });

  it("reads both posted invoice kinds and partner names, with exact amounts and open invoices first", async () => {
    const row = { partner_id: "p", gross_total: "900719925474099.99", amount_open: "0.01", amount_paid: "900719925474099.98" };
    const { context, calls } = fixture(role, {
      invoice_open_amounts: [
        { ...row, invoice_id: "paid", kind: "sales", amount_open: "0.00", amount_paid: row.gross_total },
        { ...row, invoice_id: "open", kind: "purchase" },
      ],
      partners: [{ id: "p", name: "Partner" }],
      invoices: [
        { id: "paid", status: "posted", net_total: "900719925474099.98", vat_total: "0.01" },
        { id: "open", status: "posted", net_total: "900719925474099.97", vat_total: "0.02" },
      ],
    });
    const result = await getOwnerInvoices(context, "throughPeriod");
    expect(result.map(({ id }) => id)).toEqual(["open", "paid"]);
    expect(result[0]).toMatchObject({
      partnerName: "Partner", grossTotal: BigInt("90071992547409999"), amountOpen: BigInt(1), amountPaid: BigInt("90071992547409998"),
      netTotal: BigInt("90071992547409997"), vatTotal: BigInt(2),
    });
    expect(calls).toEqual(expect.arrayContaining([
      ["invoice_open_amounts", "eq", "company_id", "company"], ["partners", "eq", "company_id", "company"],
      ["invoice_open_amounts", "in", "kind", ["sales", "purchase"]],
      ["invoice_open_amounts", "lte", "issue_date", "2028-02-29"],
      ["invoices", "eq", "company_id", "company"], ["invoices", "lte", "issue_date", "2028-02-29"],
      ["invoices", "select", expect.stringContaining("net_total::text,vat_total::text")],
      ["invoice_open_amounts", "select", expect.stringContaining("gross_total::text,amount_open::text,amount_paid::text")],
    ]));
    expect(calls.some((call) => call[1] === "gt")).toBe(false);
  });

  it("reads stored invoice drafts with unknown amounts and excludes reversed invoices", async () => {
    const draftId = "00000000-0000-4000-8000-000000000001";
    const { context } = fixture(role, { partners: [{ id: "p", name: "Partner" }], invoices: [
      { id: draftId, company_id: "company", status: "draft", kind: "sales", partner_id: "p",
        number: `draft-${draftId}`, issue_date: "2028-02-05", due_date: "2028-02-28",
        gross_total: "0.00", net_total: "0.00", vat_total: "0.00" },
      { id: "reversed", status: "posted", partner_id: "p", gross_total: "1.00", net_total: "1.00", vat_total: "0.00" },
    ], invoice_lines: [{ invoice_id: draftId, quantity: "2", unit_price: "5.00", net: "10.00", vat: "0.00" }] });
    const rows = await getOwnerInvoices(context, "throughPeriod");
    expect(rows).toEqual([expect.objectContaining({ id: draftId, draft: true, amountOpen: null, grossTotal: null, netTotal: null, vatTotal: null })]);
  });

  it("filters the summary invoice list to open amounts and orders it by due date", async () => {
    const { context, calls } = fixture(role);
    await expect(getOwnerInvoices(context, "open")).resolves.toEqual([]);
    expect(calls).toContainEqual(["invoice_open_amounts", "gt", "amount_open", 0]);
    expect(calls).toContainEqual(["invoice_open_amounts", "order", "due_date", { nullsFirst: false }]);
    expect(calls.some((call) => call[1] === "lte")).toBe(false);
  });

  const reads = [
    ["bank_lines", getOwnerBankQuestions], ["entry_drafts", getOwnerDrafts],
    ["entry_draft_lines", getOwnerDrafts], ["journal_entries", getOwnerRecentEntries],
    ["invoice_open_amounts", (context: PeriodContext) => getOwnerInvoices(context, "throughPeriod")],
    ["partners", (context: PeriodContext) => getOwnerInvoices(context, "open")],
    ["invoices", (context: PeriodContext) => getOwnerInvoices(context, "throughPeriod")],
  ] as const;
  it.each(reads)("handles empty results and propagates %s errors", async (table, read) => {
    await expect(read(fixture(role).context)).resolves.toEqual([]);
    await expect(read(fixture(role, {}, table).context)).rejects.toEqual(failure);
  });

  it("propagates journal-line errors and rejects missing journal totals or invoice partners", async () => {
    const entries = { journal_entries: [{ id: "j1" }] };
    await expect(getOwnerRecentEntries(fixture(role, entries, "journal_lines").context)).rejects.toEqual(failure);
    await expect(getOwnerRecentEntries(fixture(role, entries).context)).rejects.toThrow("Missing journal lines");
    await expect(getOwnerInvoices(fixture(role, { invoice_open_amounts: [{ partner_id: "missing" }] }).context, "open"))
      .rejects.toThrow("Invoice without a partner");
  });
});
