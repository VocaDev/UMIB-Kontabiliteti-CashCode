import { beforeEach, describe, expect, it, vi } from "vitest";

// A fake Supabase client: each table call is recorded, and its answer is scripted per test as "table.op".
type Answer = { data?: unknown; error?: { code?: string; message?: string } | null };
type Call = { table: string; op: string; payload?: unknown; filters: Record<string, unknown> };
let answers: Record<string, Answer[]> = {};
const calls: Call[] = [];
const rpcCalls: { fn: string; args: unknown }[] = [];

function from(table: string) {
  const call: Call = { table, op: "select", filters: {} };
  calls.push(call);
  const answer = async () => ({ data: null, error: null, ...answers[`${table}.${call.op}`]?.shift() });
  const chain = {
    select: () => chain,
    insert: (payload: unknown) => ((call.op = "insert"), (call.payload = payload), chain),
    update: (payload: unknown) => ((call.op = "update"), (call.payload = payload), chain),
    delete: () => ((call.op = "delete"), chain),
    eq: (key: string, value: unknown) => ((call.filters[key] = value), chain),
    in: () => chain,
    single: answer,
    maybeSingle: answer,
    then: (resolve: (v: unknown) => unknown) => answer().then(resolve),
  };
  return chain;
}

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
    from,
    rpc: async (fn: string, args: unknown) => {
      rpcCalls.push({ fn, args });
      return answers[`rpc.${fn}`]?.shift() ?? { data: null, error: { message: "no answer scripted" } };
    },
  }),
}));

vi.mock("../tenancy/queries", async () => {
  const { createClient } = await import("../../lib/supabase/server");
  return { resolveCompany: async () => ({ status: "ready", company: { id: COMPANY }, role: "accountant", db: await createClient() }) };
});
const { issueInvoice } = await import("./issue-actions");

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [COMPANY, REQUEST, CUSTOMER, CATEGORY, REVENUE, INVOICE, RATE_18] = [1, 2, 3, 4, 5, 6, 7].map(id);
const input = (over: Record<string, unknown> = {}) => ({
  companyId: COMPANY, requestId: REQUEST, customerId: CUSTOMER, categoryId: CATEGORY, issueDate: "2026-11-30", dueDate: null,
  lines: [{ description: "Shërbime", quantity: "2", price: "50.00", rateCode: "standard" }], ...over,
});
const script = (vatRegistered = true) => {
  answers = {
    "partners.select": [{ data: { id: CUSTOMER } }],
    "categories.select": [{ data: { account_id: REVENUE } }],
    "companies.select": [{ data: { vat_registered: vatRegistered } }],
    "vat_rates.select": [{ data: [
      { id: id(8), code: "standard", rate: "16.00", valid_from: "2010-01-01", valid_to: "2015-08-31" },
      { id: RATE_18, code: "standard", rate: "18.00", valid_from: "2015-09-01", valid_to: null },
    ] }],
    "invoices.insert": [{ data: { id: INVOICE } }],
    "rpc.post_invoice": [{ data: id(9) }],
  };
  // The read after posting: the number post_invoice gave.
  answers["invoices.select"] = [{ data: { number: "SH-2026-0001", gross_total: "118.00" } }];
};
const op = (table: string, name: string) => calls.filter((c) => c.table === table && c.op === name);

beforeEach(() => {
  calls.length = 0;
  rpcCalls.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
  script();
});

describe("issueInvoice (B11)", () => {
  it("refuses to issue for any client other than the open client", async () => {
    expect(await issueInvoice(input({ companyId: id(99) }))).toEqual({ ok: false, code: "KX006" });
    expect(calls).toEqual([]);
  });
  it("saves a sales draft numbered by the request, its lines at the rate of the date, posts it and returns the SH number", async () => {
    expect(await issueInvoice(input())).toEqual({ ok: true, invoiceId: INVOICE, number: "SH-2026-0001", gross: "118.00" });
    expect(op("invoices", "insert")[0].payload).toEqual({
      company_id: COMPANY, kind: "sales", partner_id: CUSTOMER, number: `draft-${REQUEST}`, issue_date: "2026-11-30", due_date: null,
    });
    expect(op("invoice_lines", "insert")[0].payload).toEqual([{
      company_id: COMPANY, invoice_id: INVOICE, line_no: 1, description: "Shërbime", quantity: "2.000", unit_price: "50.00",
      vat_rate_id: RATE_18, account_id: REVENUE, net: "100.00", vat: "18.00",
    }]);
    expect(rpcCalls).toEqual([{ fn: "post_invoice", args: { p_invoice_id: INVOICE } }]);
  });

  it("refuses a customer the company doesn't have, and VAT for a company that isn't VAT-registered", async () => {
    answers["partners.select"] = [{ data: null }];
    expect(await issueInvoice(input())).toEqual({ ok: false, code: "customer" });
    script(false);
    expect(await issueInvoice(input())).toEqual({ ok: false, code: "vat" });
    expect(op("invoices", "insert")).toEqual([]);
  });

  it("on a retry, puts the lines on the draft that a failed post left", async () => {
    answers["invoices.insert"] = [{ error: { code: "23505", message: "duplicate key" } }];
    answers["invoices.select"] = [{ data: { id: INVOICE } }, { data: { number: "SH-2026-0002", gross_total: "118.00" } }];
    expect(await issueInvoice(input())).toMatchObject({ ok: true, number: "SH-2026-0002" });
    expect(op("invoice_lines", "delete")[0].filters).toEqual({ invoice_id: INVOICE });
    expect(op("invoice_lines", "insert")).toHaveLength(1);
  });

  it("passes on post_invoice's refusal (a sealed or a declared month) and leaves no draft invoice (#388)", async () => {
    for (const code of ["KX004", "KX013"]) {
      calls.length = 0;
      script();
      answers["rpc.post_invoice"] = [{ error: { message: code } }];
      expect(await issueInvoice(input())).toEqual({ ok: false, code });
      expect(op("invoices", "delete").map((c) => c.filters)).toEqual([{ id: INVOICE, status: "draft" }]);
    }
  });

  it("keeps the draft invoice when the answer is lost, for the retry", async () => {
    answers["rpc.post_invoice"] = [{ error: { message: "connection lost" } }];
    expect(await issueInvoice(input())).toEqual({ ok: false, code: "failed" });
    expect(op("invoices", "delete")).toEqual([]);
  });
});
