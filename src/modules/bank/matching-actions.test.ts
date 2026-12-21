import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

// A real Supabase client over a scripted fetch, standing in for the database: the bank lines, what
// suggest_bank_matches returns, and reconcile_bank_line, which refuses a line matched before (KX010).
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const COMPANY = id(1);
const ACCOUNT = id(2);
const [SAFE, DECIDE, TWO, NONE] = [id(11), id(12), id(13), id(14)];
const [INV_A, INV_B, INV_C, ENTRY] = [id(21), id(22), id(23), id(24)];
// Two more safe lines, used where "accept all safe" meets a line in a sealed month in the middle.
const [SEALED, LAST] = [id(15), id(16)];
const [INV_SEALED, INV_LAST] = [id(25), id(26)];
const [BANK, FEES, PAYABLES] = [id(31), id(32), id(33)];

type Call = { path: string; params: URLSearchParams; body: Record<string, unknown> | null };
let calls: Call[] = [];
let reconciled: Set<string>;
// The lines whose payment would post in a sealed month (KX004) or on a date with no period (KX005).
let sealed: Set<string>;
let noPeriod: Set<string>;
let moreSafe = false;
// What ask_about_line and answer_line refuse with (#355).
let refusal: string | null = null;
let role: "admin" | "accountant" | "owner" = "admin";
let companyId = COMPANY;

const line = (lineId: string, amount: string, extra: Record<string, unknown> = {}) => ({
  id: lineId, bank_account_id: ACCOUNT, booking_date: "2026-11-20", amount, reference: null, counterparty: null,
  status: reconciled.has(lineId) ? "reconciled" : "imported", statement_id: null, row_no: null, bank_line_questions: [], ...extra,
});
const suggestion = (lineId: string, grp: "safe" | "decide", target: { invoice_id?: string; entry_id?: string }, documentNo: string) => ({
  bank_line_id: lineId, grp, kind: target.invoice_id ? "invoice" : "entry", invoice_id: target.invoice_id ?? null,
  entry_id: target.entry_id ?? null, document_no: documentNo, partner_name: "Liria Retailers",
});

function respond(path: string, body: Record<string, unknown> | null) {
  if (path.endsWith("/bank_reconciliation")) {
    return Response.json([{ bank_account_id: ACCOUNT, bank_name: "ProCredit", books_balance: "100.00", unreconciled: "0.00", statement_balance: "100.00" }]);
  }
  if (path.endsWith("/accounts")) {
    return Response.json([BANK, FEES, PAYABLES].map((accountId, i) => ({ id: accountId, code: ["2610", "6810", "4010"][i], name_sq: "x", name_en: null, type: "asset" })));
  }
  if (path.endsWith("/posting_accounts")) return Response.json([{ purpose: "payables", account_id: PAYABLES }]);
  if (path.endsWith("/bank_lines")) {
    const extra = moreSafe ? [line(SEALED, "30.00", { booking_date: "2026-09-30" }), line(LAST, "40.00")] : [];
    return Response.json([line(SAFE, "118.00"), ...extra, line(DECIDE, "50.00"), line(TWO, "-20.00"), line(NONE, "-2.00")]);
  }
  if (path.endsWith("/rpc/suggest_bank_matches")) {
    return Response.json([
      suggestion(SAFE, "safe", { invoice_id: INV_A }, "SH-2026-0001"),
      suggestion(DECIDE, "decide", { invoice_id: INV_B }, "SH-2026-0002"),
      suggestion(TWO, "decide", { invoice_id: INV_C }, "BL-7"),
      suggestion(TWO, "decide", { entry_id: ENTRY }, "RK-2026-0009"),
      ...(moreSafe ? [suggestion(SEALED, "safe", { invoice_id: INV_SEALED }, "SH-2026-0003"),
        suggestion(LAST, "safe", { invoice_id: INV_LAST }, "SH-2026-0004")] : []),
    ].filter((row) => !reconciled.has(row.bank_line_id)));
  }
  if (path.endsWith("/rpc/reconcile_bank_line")) {
    const lineId = String(body?.p_bank_line_id);
    if (reconciled.has(lineId)) return Response.json({ message: "KX010", code: "P0001" }, { status: 400 });
    if (refusal) return Response.json({ message: refusal, code: "P0001" }, { status: 400 });
    if (body?.p_account_id === BANK) return Response.json({ message: "KX007", code: "P0001" }, { status: 400 });
    if (sealed.has(lineId)) return Response.json({ message: "KX004", code: "P0001" }, { status: 400 });
    if (noPeriod.has(lineId)) return Response.json({ message: "KX005", code: "P0001" }, { status: 400 });
    reconciled.add(lineId);
    return Response.json({ bank_line_id: lineId });
  }
  if (/\/rpc\/(ask_about|answer)_line$/.test(path) && refusal) return Response.json({ message: refusal, code: "P0001" }, { status: 400 });
  return Response.json([]);
}

const db = createClient("https://test.kontix.invalid", "test-key", {
  global: {
    fetch: async (url, init) => {
      const { pathname, searchParams } = new URL(String(url));
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ path: pathname, params: searchParams, body });
      return respond(pathname, body);
    },
  },
});

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../tenancy/queries", () => ({
  resolveCompany: async () => ({ status: "ready", db, role, company: { id: companyId } }),
}));

const { acceptSafeMatches, answerClientQuestion, askClient, confirmMatch, postLineToAccount } = await import("./matching-actions");
const reconcileCalls = () => calls.filter((call) => call.path.endsWith("/rpc/reconcile_bank_line")).map((call) => call.body);

beforeEach(() => {
  calls = [];
  reconciled = new Set();
  sealed = new Set();
  noPeriod = new Set();
  moreSafe = false;
  refusal = null;
  role = "admin";
  companyId = COMPANY;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("confirmMatch", () => {
  it("links a line to the picked invoice through reconcile_bank_line", async () => {
    expect(await confirmMatch({ companyId: COMPANY, lineId: DECIDE, invoiceId: INV_B, entryId: null })).toEqual({ ok: true });
    expect(reconcileCalls()).toEqual([{ p_bank_line_id: DECIDE, p_invoice_id: INV_B, p_entry_id: null, p_account_id: null }]);
  });

  it("can't confirm a line twice: the second time says it is linked already", async () => {
    await confirmMatch({ companyId: COMPANY, lineId: SAFE, invoiceId: INV_A, entryId: null });
    expect(await confirmMatch({ companyId: COMPANY, lineId: SAFE, invoiceId: INV_A, entryId: null }))
      .toEqual({ ok: false, code: "alreadyMatched" });
  });

  it("says the month is sealed (KX004) or has no period (KX005), not \"try again\"", async () => {
    sealed.add(SAFE);
    expect(await confirmMatch({ companyId: COMPANY, lineId: SAFE, invoiceId: INV_A, entryId: null })).toEqual({ ok: false, code: "monthSealed" });
    noPeriod.add(DECIDE);
    expect(await confirmMatch({ companyId: COMPANY, lineId: DECIDE, invoiceId: INV_B, entryId: null })).toEqual({ ok: false, code: "noPeriod" });
    expect(reconciled.size).toBe(0);
  });

  it("refuses the owner, another company and a link to both an invoice and an entry, without calling the database", async () => {
    expect(await confirmMatch({ companyId: COMPANY, lineId: SAFE, invoiceId: INV_A, entryId: ENTRY })).toEqual({ ok: false, code: "invalid" });
    companyId = id(99);
    expect(await confirmMatch({ companyId: COMPANY, lineId: SAFE, invoiceId: INV_A, entryId: null })).toEqual({ ok: false, code: "companyChanged" });
    companyId = COMPANY;
    role = "owner";
    expect(await confirmMatch({ companyId: COMPANY, lineId: SAFE, invoiceId: INV_A, entryId: null })).toEqual({ ok: false, code: "unauthorized" });
    expect(reconcileCalls()).toEqual([]);
  });
});

describe("postLineToAccount (#237)", () => {
  const input = { companyId: COMPANY, lineId: NONE, accountId: FEES };

  it("writes the line against the picked account through reconcile_bank_line, once", async () => {
    expect(await postLineToAccount(input)).toEqual({ ok: true });
    expect(await postLineToAccount(input)).toEqual({ ok: false, code: "alreadyMatched" });
    expect(reconcileCalls()[0]).toEqual({ p_bank_line_id: NONE, p_invoice_id: null, p_entry_id: null, p_account_id: FEES });
  });

  it("says which VAT account to pick when the direction is wrong (KX031), not \"failed\"", async () => {
    refusal = "KX031";
    expect(await postLineToAccount(input)).toEqual({ ok: false, code: "vatAccount" });
    expect(reconciled.size).toBe(0);
  });

  it("refuses an account the choice doesn't offer, the bank's own, and a sealed month, each with its reason", async () => {
    expect(await postLineToAccount({ ...input, accountId: PAYABLES })).toEqual({ ok: false, code: "account" });
    expect(await postLineToAccount({ ...input, accountId: "" })).toEqual({ ok: false, code: "account" });
    expect(reconcileCalls()).toEqual([]);
    expect(await postLineToAccount({ ...input, accountId: BANK })).toEqual({ ok: false, code: "account" });
    sealed.add(NONE);
    expect(await postLineToAccount(input)).toEqual({ ok: false, code: "monthSealed" });
    expect(reconciled.size).toBe(0);
  });

  it("refuses the owner and another client's page, without calling the database", async () => {
    role = "owner";
    expect(await postLineToAccount(input)).toEqual({ ok: false, code: "unauthorized" });
    role = "accountant";
    companyId = id(99);
    expect(await postLineToAccount(input)).toEqual({ ok: false, code: "companyChanged" });
    expect(calls).toEqual([]);
  });
});

describe("acceptSafeMatches", () => {
  it("accepts only the lines whose one suggestion is safe", async () => {
    expect(await acceptSafeMatches({ companyId: COMPANY })).toEqual({ ok: true, accepted: 1, skipped: 0 });
    expect(reconcileCalls()).toEqual([{ p_bank_line_id: SAFE, p_invoice_id: INV_A, p_entry_id: null, p_account_id: null }]);
  });

  it("finds nothing left to accept the second time", async () => {
    await acceptSafeMatches({ companyId: COMPANY });
    expect(await acceptSafeMatches({ companyId: COMPANY })).toEqual({ ok: true, accepted: 0, skipped: 0 });
    expect(reconcileCalls()).toHaveLength(1);
  });

  it("skips a line in a sealed month in the middle, links the others and counts the skipped one", async () => {
    moreSafe = true;
    sealed.add(SEALED);
    expect(await acceptSafeMatches({ companyId: COMPANY })).toEqual({ ok: true, accepted: 2, skipped: 1 });
    expect(reconcileCalls().map((body) => body?.p_bank_line_id)).toEqual([SAFE, SEALED, LAST]);
    expect([...reconciled].sort()).toEqual([SAFE, LAST].sort());
  });

  it("skips a line with no accounting period the same way", async () => {
    moreSafe = true;
    noPeriod.add(SEALED);
    expect(await acceptSafeMatches({ companyId: COMPANY })).toEqual({ ok: true, accepted: 2, skipped: 1 });
  });

  it("is refused for the owner", async () => {
    role = "owner";
    expect(await acceptSafeMatches({ companyId: COMPANY })).toEqual({ ok: false, code: "unauthorized" });
    expect(calls).toEqual([]);
  });
});

describe("askClient and answerClientQuestion (#355)", () => {
  const input = { companyId: COMPANY, lineId: NONE, text: " Për çfarë ishte? " };

  it("the accountant asks and the owner answers, each through its own function, with the text trimmed", async () => {
    role = "accountant";
    expect(await askClient(input)).toEqual({ ok: true });
    role = "owner";
    expect(await answerClientQuestion({ ...input, text: "Qiraja" })).toEqual({ ok: true });
    expect(calls.map(({ path, body }) => [path, body])).toEqual([
      ["/rest/v1/rpc/ask_about_line", { p_bank_line_id: NONE, p_question: "Për çfarë ishte?" }],
      ["/rest/v1/rpc/answer_line", { p_bank_line_id: NONE, p_answer: "Qiraja" }],
    ]);
  });

  it("refuses the wrong role, another company and an empty or too long text, without calling the database", async () => {
    role = "owner";
    expect(await askClient(input)).toEqual({ ok: false, code: "unauthorized" });
    role = "accountant";
    expect(await answerClientQuestion(input)).toEqual({ ok: false, code: "unauthorized" });
    for (const text of [" ", "a".repeat(501), undefined as unknown as string]) {
      expect(await askClient({ ...input, text })).toEqual({ ok: false, code: "invalid" });
    }
    companyId = id(99);
    expect(await askClient(input)).toEqual({ ok: false, code: "companyChanged" });
    expect(calls).toEqual([]);
  });

  it.each([["KX010", "closed"], ["KX006", "unauthorized"], ["KX007", "invalid"], ["boom", "failed"]])("turns %s into %s", async (message, code) => {
    refusal = message;
    expect(await askClient(input)).toEqual({ ok: false, code });
    expect(await answerClientQuestion(input)).toEqual({ ok: false, code });
  });
});
