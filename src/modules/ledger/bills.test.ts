import { beforeEach, describe, expect, it, vi } from "vitest";
import { COMPANY, EXPENSE, IN_18, PARTNER, uid } from "./test-data";

// A fake Supabase client: each table call is recorded, and its answer is scripted per test as "table.op".
type Answer = { data?: unknown; error?: { code?: string; message?: string } | null };
type Call = { table: string; op: string; payload?: unknown; filters: Record<string, unknown> };
let answers: Record<string, Answer[]> = {};
const calls: Call[] = [];
const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];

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
    rpc: async (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      return answers[`rpc.${fn}`]?.shift() ?? { data: null, error: { message: "no answer scripted" } };
    },
  }),
}));

const { payBill, paySupplierBalance, saveUnpaidBill } = await import("./actions");

const INVOICE = uid(70);
const ENTRY = uid(71);
const RATE_18 = uid(72);
const bill = (over: Record<string, unknown> = {}) => ({
  companyId: COMPANY, categoryId: EXPENSE, partnerId: PARTNER, number: "F-77", issueDate: "2026-11-26",
  gross: "118.00", vatCodeId: IN_18, description: "Qiraja · Pronat Gashi", ...over,
});
const script = (vatRegistered = true) => {
  answers = {
    "categories.select": [{ data: { account_id: EXPENSE } }],
    "companies.select": [{ data: { vat_registered: vatRegistered } }],
    "vat_codes.select": [{ data: { code: "in_18", vat_rate_code: "standard" } }],
    "vat_rates.select": [{ data: [
      { id: uid(73), code: "standard", rate: 16, valid_from: "2010-01-01", valid_to: "2015-08-31" },
      { id: RATE_18, code: "standard", rate: 18, valid_from: "2015-09-01", valid_to: null },
    ] }],
    "invoices.insert": [{ data: { id: INVOICE } }],
    "rpc.post_invoice": [{ data: ENTRY }],
  };
};
const op = (table: string, name: string) => calls.filter((c) => c.table === table && c.op === name);

beforeEach(() => {
  calls.length = 0;
  rpcCalls.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
  script();
});

describe("saveUnpaidBill", () => {
  it("holds back the tax of an unpaid rent after the bill is posted, and says when that isn't saved (#392)", async () => {
    answers["rpc.post_rent_tax"] = [{ data: uid(74) }];
    expect(await saveUnpaidBill(bill({ rentTax: "withheld" }))).toEqual({ ok: true, data: { invoiceId: INVOICE, entryId: ENTRY } });
    expect(rpcCalls.at(-1)).toEqual({ fn: "post_rent_tax", args: { p_entry_id: ENTRY, p_decision: "withheld" } });
    script();
    expect(await saveUnpaidBill(bill({ rentTax: "withheld" }))).toEqual({ ok: true, data: { invoiceId: INVOICE, entryId: ENTRY, rentTaxOpen: true } });
  });

  it("saves a purchase invoice with one line at the rate valid on the date, then posts it with post_invoice", async () => {
    expect(await saveUnpaidBill(bill())).toEqual({ ok: true, data: { invoiceId: INVOICE, entryId: ENTRY } });
    expect(op("invoices", "insert")[0].payload).toEqual({
      company_id: COMPANY, kind: "purchase", partner_id: PARTNER, number: "F-77", issue_date: "2026-11-26",
    });
    expect(op("invoice_lines", "insert")[0].payload).toEqual({
      company_id: COMPANY, invoice_id: INVOICE, line_no: 1, description: "Qiraja · Pronat Gashi",
      quantity: "1", unit_price: "100.00", vat_rate_id: RATE_18, account_id: EXPENSE, net: "100.00", vat: "18.00",
    });
    expect(rpcCalls).toEqual([{ fn: "post_invoice", args: { p_invoice_id: INVOICE } }]);
  });

  it("saves no VAT rate when there is no VAT", async () => {
    expect(await saveUnpaidBill(bill({ vatCodeId: null }))).toMatchObject({ ok: true });
    expect(op("invoice_lines", "insert")[0].payload).toMatchObject({ vat_rate_id: null, unit_price: "118.00", net: "118.00", vat: "0.00" });
  });

  it("B38: takes the total with VAT, so 118.00 at 18% is posted as 100.00 + 18.00, not 139.24", async () => {
    expect(await saveUnpaidBill(bill({ gross: "118.00" }))).toMatchObject({ ok: true });
    const line = op("invoice_lines", "insert")[0].payload as Record<string, string>;
    expect([line.net, line.vat]).toEqual(["100.00", "18.00"]);
  });

  it("refuses a total no net can give at the rate (100.00 at 18%), before saving anything", async () => {
    expect(await saveUnpaidBill(bill({ gross: "100.00" }))).toEqual({ ok: false, code: "vat" });
    expect(op("invoices", "insert")).toEqual([]);
  });

  it("refuses VAT for a company that isn't VAT-registered, and a code that isn't a plain purchase choice", async () => {
    script(false);
    expect(await saveUnpaidBill(bill())).toEqual({ ok: false, code: "vat" });
    script();
    answers["vat_codes.select"] = [{ data: { code: "out_18", vat_rate_code: "standard" } }];
    expect(await saveUnpaidBill(bill())).toEqual({ ok: false, code: "vat" });
    expect(op("invoices", "insert")).toEqual([]);
  });

  it("on a retry, puts the new line on the draft that a failed post left", async () => {
    answers["invoices.insert"] = [{ error: { code: "23505", message: "duplicate key" } }];
    answers["invoices.select"] = [{ data: { id: INVOICE, status: "draft" } }];
    expect(await saveUnpaidBill(bill())).toEqual({ ok: true, data: { invoiceId: INVOICE, entryId: ENTRY } });
    expect(op("invoices", "update")[0]).toMatchObject({ payload: { issue_date: "2026-11-26" }, filters: { id: INVOICE } });
    expect(op("invoice_lines", "delete")[0].filters).toEqual({ invoice_id: INVOICE });
    expect(op("invoice_lines", "insert")).toHaveLength(1);
  });

  it("returns KX010 for a bill of that supplier and number that is already posted", async () => {
    answers["invoices.insert"] = [{ error: { code: "23505", message: "duplicate key" } }];
    answers["invoices.select"] = [{ data: { id: INVOICE, status: "posted" } }];
    expect(await saveUnpaidBill(bill())).toEqual({ ok: false, code: "KX010" });
    expect(rpcCalls).toEqual([]);
  });

  it.each(["KX004", "KX013"])("a month that refuses the bill (%s) leaves no draft invoice behind (#388)", async (code) => {
    answers["rpc.post_invoice"] = [{ error: { message: code } }];
    expect(await saveUnpaidBill(bill())).toEqual({ ok: false, code });
    expect(op("invoices", "delete").map((c) => c.filters)).toEqual([{ id: INVOICE, status: "draft" }]);
  });

  it.each(["connection lost", "KX010"])("keeps the invoice when the answer may be lost or it is posted already (%s)", async (message) => {
    answers["rpc.post_invoice"] = [{ error: { message } }];
    expect((await saveUnpaidBill(bill())).ok).toBe(false);
    expect(op("invoices", "delete")).toEqual([]);
  });

  it("puts the document it is typed from on the bill, on a retry too (#389)", async () => {
    const documentId = uid(76);
    await saveUnpaidBill(bill({ documentId }));
    expect(op("invoices", "insert")[0].payload).toMatchObject({ document_id: documentId });
    script();
    answers["invoices.insert"] = [{ error: { code: "23505", message: "duplicate key" } }];
    answers["invoices.select"] = [{ data: { id: INVOICE, status: "draft" } }];
    await saveUnpaidBill(bill({ documentId }));
    expect(op("invoices", "update")[0].payload).toEqual({ issue_date: "2026-11-26", document_id: documentId });
  });
});

describe("payBill", () => {
  const pay = { companyId: COMPANY, invoiceId: INVOICE, method: "cash", amount: "20.00", paidOn: "2026-11-26", requestId: uid(74) };

  it("pays the exact requested amount, bounded by invoice_open_amounts, through record_payment", async () => {
    answers["invoice_open_amounts.select"] = [{ data: { amount_open: "101.01" } }];
    answers["rpc.record_payment"] = [{ data: ENTRY }];
    expect(await payBill({ ...pay, amount: "1.00" })).toEqual({ ok: true, data: { entryId: ENTRY } });
    expect(op("invoice_open_amounts", "select")[0].filters).toEqual({ company_id: COMPANY, invoice_id: INVOICE, kind: "purchase" });
    expect(rpcCalls).toEqual([{ fn: "record_payment", args: {
      p_invoice_id: INVOICE, p_amount: "1.00", p_paid_on: "2026-11-26", p_method: "cash", p_request_id: pay.requestId,
    } }]);
  });

  it("refuses a payment above the remaining amount", async () => {
    answers["invoice_open_amounts.select"] = [{ data: { amount_open: "19.99", issue_date: "2026-11-20" } }];
    expect(await payBill(pay)).toEqual({ ok: false, code: "tooMuch" });
    expect(rpcCalls).toEqual([]);
  });

  it("refuses a bill it can't find, and passes on KX010 for a second click", async () => {
    expect(await payBill(pay)).toEqual({ ok: false, code: "invalid" });
    answers["invoice_open_amounts.select"] = [{ data: { amount_open: "101.01" } }];
    answers["rpc.record_payment"] = [{ error: { message: "KX010" } }];
    expect(await payBill(pay)).toEqual({ ok: false, code: "KX010" });
  });

  it("says why record_payment answered KX007: nothing left (paid meanwhile) or a date before the bill", async () => {
    answers["invoice_open_amounts.select"] = [{ data: { amount_open: "0.00", issue_date: "2026-11-20" } }];
    expect(await payBill(pay)).toEqual({ ok: false, code: "notOpen" });
    expect(rpcCalls).toEqual([]);
    for (const [issueDate, code] of [["2026-11-20", "notOpen"], ["2026-11-27", "beforeIssue"]]) {
      answers["invoice_open_amounts.select"] = [{ data: { amount_open: "58.32", issue_date: issueDate } }];
      answers["rpc.record_payment"] = [{ error: { message: "KX007" } }];
      expect(await payBill(pay)).toEqual({ ok: false, code });
    }
  });

  it("passes on a sealed month (KX004)", async () => {
    answers["invoice_open_amounts.select"] = [{ data: { amount_open: "58.32", issue_date: "2026-11-20" } }];
    answers["rpc.record_payment"] = [{ error: { message: "KX004" } }];
    expect(await payBill(pay)).toEqual({ ok: false, code: "KX004" });
  });
});

describe("paySupplierBalance", () => {
  const pay = {
    companyId: COMPANY, partnerId: PARTNER, amount: "118.00", method: "bank", paidOn: "2026-12-08", requestId: uid(75),
  };

  it("pays the amount the owner confirmed through pay_supplier_balance, for a supplier or for \"Pa furnitor\"", async () => {
    answers["rpc.pay_supplier_balance"] = [{ data: ENTRY }, { data: ENTRY }];
    expect(await paySupplierBalance(pay)).toEqual({ ok: true, data: { entryId: ENTRY } });
    expect(await paySupplierBalance({ ...pay, partnerId: null, amount: " 70.5 ", method: "cash" })).toEqual({ ok: true, data: { entryId: ENTRY } });
    expect(rpcCalls).toEqual([
      { fn: "pay_supplier_balance", args: {
        p_company_id: COMPANY, p_partner_id: PARTNER, p_amount: "118.00", p_paid_on: "2026-12-08", p_method: "bank", p_request_id: pay.requestId,
      } },
      { fn: "pay_supplier_balance", args: {
        p_company_id: COMPANY, p_partner_id: null, p_amount: "70.50", p_paid_on: "2026-12-08", p_method: "cash", p_request_id: pay.requestId,
      } },
    ]);
    // Nothing is read from a table: the database checks the amount against what is owed now.
    expect(calls).toEqual([]);
  });

  it("refuses a bad payment before the database: no supplier given, a bad id, method, date or amount", async () => {
    expect(await paySupplierBalance({ ...pay, partnerId: undefined })).toEqual({ ok: false, code: "invalid" });
    expect(await paySupplierBalance({ ...pay, partnerId: "Mulliri" })).toEqual({ ok: false, code: "invalid" });
    expect(await paySupplierBalance({ ...pay, requestId: "" })).toEqual({ ok: false, code: "invalid" });
    expect(await paySupplierBalance({ ...pay, method: "card" })).toEqual({ ok: false, code: "invalid" });
    expect(await paySupplierBalance({ ...pay, paidOn: "2026-13-01" })).toEqual({ ok: false, code: "invalid" });
    expect(await paySupplierBalance(null)).toEqual({ ok: false, code: "invalid" });
    for (const amount of ["0", "0.00", "-5", "1.234", "1e3", "abc", "", 118]) {
      expect(await paySupplierBalance({ ...pay, amount })).toEqual({ ok: false, code: "KX007" });
    }
    expect(rpcCalls).toEqual([]);
  });

  it("reads KX007 as notOpen (paid or lowered meanwhile) and passes on the other codes", async () => {
    for (const code of ["KX007", "KX010", "KX004", "KX006"]) {
      answers["rpc.pay_supplier_balance"] = [{ error: { message: code } }];
      expect(await paySupplierBalance(pay)).toEqual({ ok: false, code: code === "KX007" ? "notOpen" : code });
    }
    answers["rpc.pay_supplier_balance"] = [{ data: null }];
    expect(await paySupplierBalance(pay)).toEqual({ ok: false, code: "failed" });
  });
});
