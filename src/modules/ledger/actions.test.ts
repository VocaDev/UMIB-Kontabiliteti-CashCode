import { beforeEach, describe, expect, it, vi } from "vitest";
import { sumCents } from "../../lib/money";
import { BANK, CASH, COMPANY, EXPENSE, IN_18, POSTING_ROWS, VAT_CODES, VAT_IN, VAT_RATES, uid } from "./test-data";

// A fake Supabase client. Reads return the rows of a table (any filter is accepted); rpc is scripted per test.
type RpcAnswer = { data: unknown; error: { message: string } | null };
let signedIn = true;
let throwOnRpc = false;
let rpcAnswers: Record<string, RpcAnswer[]> = {};
const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
const tables: Record<string, unknown[]> = {};

function from(table: string) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    in: () => chain,
    maybeSingle: async () => ({ data: tables[table]?.[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => unknown) => resolve({ data: tables[table] ?? [], error: null }),
  };
  return chain;
}

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: signedIn ? { id: "user-1" } : null } }) },
    from,
    rpc: async (fn: string, args: Record<string, unknown>) => {
      if (throwOnRpc) throw new Error("network down");
      rpcCalls.push({ fn, args });
      return rpcAnswers[fn]?.shift() ?? { data: null, error: { message: "no answer scripted" } };
    },
  }),
}));

const { approveDrafts, postDraft, recordDraft, recordPlainDraft, rejectDraft, reverseEntry, saveDraft, savePlainDraft } = await import("./actions");
const { revalidatePath } = await import("next/cache");

const DRAFT = uid(500);
const ENTRY = uid(600);
const ok = (data: unknown): RpcAnswer => ({ data, error: null });
const fail = (message: string): RpcAnswer => ({ data: null, error: { message } });

const line = (over: Record<string, unknown> = {}) => ({ accountId: EXPENSE, debit: "100.00", credit: "0.00", ...over });
const lines = (extra: Record<string, unknown>[] = []) => [line(), line({ accountId: CASH, debit: "0.00", credit: "100.00" }), ...extra];
const draft = (over: Record<string, unknown> = {}) => ({
  companyId: COMPANY, entryDate: "2026-11-18", description: "Qiraja", source: "manual", lines: lines(), ...over,
});

beforeEach(() => {
  signedIn = true;
  throwOnRpc = false;
  rpcAnswers = {};
  rpcCalls.length = 0;
  tables.vat_codes = VAT_CODES;
  tables.vat_rates = VAT_RATES;
  tables.posting_accounts = POSTING_ROWS;
  tables.categories = [{ id: uid(5), direction: "in", account_id: EXPENSE }];
  tables.entry_drafts = [];
  vi.mocked(revalidatePath).mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("every action", () => {
  it("refuses when nobody is signed in, and never calls the database", async () => {
    signedIn = false;
    expect(await saveDraft(draft())).toEqual({ ok: false, code: "signedOut" });
    expect(await savePlainDraft({})).toEqual({ ok: false, code: "invalid" });
    expect(await postDraft({ draftId: DRAFT })).toEqual({ ok: false, code: "signedOut" });
    expect(await rejectDraft({ draftId: DRAFT })).toEqual({ ok: false, code: "signedOut" });
    expect(rpcCalls).toEqual([]);
  });

  it("turns an unexpected error into 'failed' and logs only its name", async () => {
    throwOnRpc = true;
    expect(await postDraft({ draftId: DRAFT })).toEqual({ ok: false, code: "failed" });
    expect(console.error).toHaveBeenCalledWith("ledger action failed", "Error");
  });

  it("hides the text of an error that is not a KX code", async () => {
    rpcAnswers.post_draft = [fail('function post_draft(uuid) does not exist')];
    expect(await postDraft({ draftId: DRAFT })).toEqual({ ok: false, code: "failed" });
  });
});

describe("saveDraft", () => {
  it("sends the draft to save_draft as one jsonb and returns the draft id", async () => {
    rpcAnswers.save_draft = [ok(DRAFT)];
    expect(await saveDraft(draft())).toEqual({ ok: true, data: { draftId: DRAFT } });
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0].fn).toBe("save_draft");
    expect(Object.keys(rpcCalls[0].args)).toEqual(["p_draft"]);
    expect(rpcCalls[0].args.p_draft).toMatchObject({ company_id: COMPANY, entry_date: "2026-11-18", source: "manual", id: null });
    expect(revalidatePath).toHaveBeenCalled();
  });

  it("stops an unbalanced draft before the database (KX001) and a single line (KX002)", async () => {
    expect(await saveDraft(draft({ lines: [line(), line({ accountId: CASH, debit: "0.00", credit: "99.99" })] }))).toEqual({ ok: false, code: "KX001" });
    expect(await saveDraft(draft({ lines: [line()] }))).toEqual({ ok: false, code: "KX002" });
    expect(rpcCalls).toEqual([]);
  });

  it("recomputes the VAT: 0,01 € off is accepted, 0,02 € off is refused", async () => {
    // Always balanced: the cash line is the base plus the VAT that was typed.
    const withVat = (tax: string, total: string) =>
      draft({
        lines: [
          line({ vatCodeId: IN_18, vatRole: "base" }),
          line({ accountId: VAT_IN, debit: tax, vatCodeId: IN_18, vatRole: "tax" }),
          line({ accountId: CASH, debit: "0.00", credit: total }),
        ],
      });
    rpcAnswers.save_draft = [ok(DRAFT)];
    expect((await saveDraft(withVat("18.01", "118.01"))).ok).toBe(true);
    expect(rpcCalls).toHaveLength(1);
    expect(await saveDraft(withVat("18.02", "118.02"))).toEqual({ ok: false, code: "vat" });
    expect(rpcCalls).toHaveLength(1); // the database was not asked
  });

  it("an owner-role user gets KX006 from the database", async () => {
    rpcAnswers.save_draft = [fail("KX006")];
    expect(await saveDraft(draft())).toEqual({ ok: false, code: "KX006" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("passes an existing draft's id so the database replaces its lines", async () => {
    rpcAnswers.save_draft = [ok(DRAFT)];
    await saveDraft(draft({ id: DRAFT }));
    expect(rpcCalls[0].args.p_draft).toMatchObject({ id: DRAFT });
  });
});

describe("savePlainDraft", () => {
  const plain = (over: Record<string, unknown> = {}) => ({
    companyId: COMPANY, entryDate: "2026-11-18", description: "Qiraja", categoryId: uid(5), amount: "118.00", vatCodeId: IN_18, paidBy: "bank", partnerId: uid(9), ...over,
  });
  const savedLines = () => (rpcCalls[0].args.p_draft as { lines: { account_id: string; debit: string; credit: string; vat_role: string | null }[] }).lines;

  it("builds the lines from the category and the posting accounts, then saves them as a manual draft", async () => {
    rpcAnswers.save_draft = [ok(DRAFT)];
    expect(await savePlainDraft(plain())).toEqual({ ok: true, data: { draftId: DRAFT } });
    expect(savedLines().map((l) => [l.account_id, l.debit, l.credit, l.vat_role])).toEqual([
      [EXPENSE, "100.00", "0.00", "base"],
      [VAT_IN, "18.00", "0.00", "tax"],
      [BANK, "0.00", "118.00", null],
    ]);
    expect(rpcCalls[0].args.p_draft).toMatchObject({ source: "manual", category_id: uid(5) });
  });

  it("needs the supplier when the VAT is deducted, and only then (#387)", async () => {
    expect(await savePlainDraft(plain({ partnerId: null }))).toEqual({ ok: false, code: "supplier" });
    expect(rpcCalls).toEqual([]);
    rpcAnswers.save_draft = [ok(DRAFT)];
    expect(await savePlainDraft(plain({ partnerId: null, vatCodeId: null }))).toEqual({ ok: true, data: { draftId: DRAFT } });
  });

  it("a draft the AI read needs only the supplier's name: \"Po\" adds the supplier", async () => {
    const changed = plain({ id: DRAFT, partnerId: null });
    tables.entry_drafts = [{ name: "  " }];
    expect(await savePlainDraft(changed)).toEqual({ ok: false, code: "supplier" });
    expect(rpcCalls).toEqual([]);
    tables.entry_drafts = [{ name: "Interneti Vala Sh.p.k." }];
    rpcAnswers.save_draft = [ok(DRAFT)];
    expect(await savePlainDraft(changed)).toEqual({ ok: true, data: { draftId: DRAFT } });
    // Without a draft behind it there is no document to read the name from.
    expect(await savePlainDraft(plain({ partnerId: null }))).toEqual({ ok: false, code: "supplier" });
  });

  it("rounds to the cent: 0,10 € at 18 % saves 0,08 + 0,02 and balances", async () => {
    rpcAnswers.save_draft = [ok(DRAFT)];
    await savePlainDraft(plain({ amount: "0.10" }));
    const saved = savedLines();
    expect(sumCents(saved.map((l) => l.debit))).toBe(sumCents(saved.map((l) => l.credit)));
    expect(saved.map((l) => l.debit)).toEqual(["0.08", "0.02", "0.00"]);
  });

  it("refuses a category of another company or an inactive one (nothing found)", async () => {
    tables.categories = [];
    expect(await savePlainDraft(plain())).toEqual({ ok: false, code: "invalid" });
    expect(rpcCalls).toEqual([]);
  });

  it("refuses a posting account that the company has not mapped (KX003)", async () => {
    tables.posting_accounts = POSTING_ROWS.filter((r) => r.purpose !== "bank");
    expect(await savePlainDraft(plain())).toEqual({ ok: false, code: "KX003" });
    expect(rpcCalls).toEqual([]);
  });
});

describe("recordDraft and recordPlainDraft (#388): one call to the database, so a refusal leaves nothing", () => {
  const plain = (over: Record<string, unknown> = {}) => ({
    id: DRAFT, companyId: COMPANY, entryDate: "2026-11-18", description: "Qiraja", categoryId: uid(5), amount: "118.00", vatCodeId: IN_18, paidBy: "bank", partnerId: uid(9), ...over,
  });

  it("sends the form's id and the whole entry to record_draft, and nothing else", async () => {
    rpcAnswers.record_draft = [ok(ENTRY), ok(ENTRY)];
    expect(await recordDraft(draft({ id: DRAFT }))).toEqual({ ok: true, data: { entryId: ENTRY } });
    expect(await recordPlainDraft(plain())).toEqual({ ok: true, data: { entryId: ENTRY } });
    expect(rpcCalls.map(({ fn, args }) => [fn, args.p_draft_id])).toEqual([["record_draft", DRAFT], ["record_draft", DRAFT]]);
    expect(rpcCalls[1].args.p_draft).toMatchObject({ company_id: COMPANY, category_id: uid(5), source: "manual" });
    expect(revalidatePath).toHaveBeenCalledWith("/journal");
  });

  describe("rent (#392)", () => {
    const RENT_TAX = uid(88);
    beforeEach(() => {
      tables.accounts = [{ id: EXPENSE, code: "6020" }, { id: RENT_TAX, code: "4220" }];
      tables.tax_rates = [{ rate: "9.000", valid_from: "2015-09-01", valid_to: null }];
    });

    it("holds the tax back in the entry itself: 100.00 of rent, 109.00 to the landlord and 9.00 to ATK", async () => {
      rpcAnswers.record_draft = [ok(ENTRY)];
      expect(await recordPlainDraft(plain({ rentTax: "withheld" }))).toEqual({ ok: true, data: { entryId: ENTRY } });
      expect(rpcCalls).toHaveLength(1);
      const { lines } = rpcCalls[0].args.p_draft as { lines: { account_id: string; debit: string; credit: string }[] };
      expect(lines.map((l) => [l.account_id, l.debit, l.credit])).toEqual([
        [EXPENSE, "100.00", "0.00"], [VAT_IN, "18.00", "0.00"], [BANK, "0.00", "109.00"], [RENT_TAX, "0.00", "9.00"],
      ]);
    });

    it("remembers that the landlord is exempt, and still says the entry is recorded when that isn't saved", async () => {
      rpcAnswers.record_draft = [ok(ENTRY), ok(ENTRY)];
      rpcAnswers.post_rent_tax = [ok(uid(89)), fail("KX006")];
      expect(await recordPlainDraft(plain({ rentTax: "exempt" }))).toEqual({ ok: true, data: { entryId: ENTRY } });
      expect(rpcCalls[1]).toEqual({ fn: "post_rent_tax", args: { p_entry_id: ENTRY, p_decision: "exempt" } });
      expect(await recordPlainDraft(plain({ rentTax: "exempt" }))).toEqual({ ok: true, data: { entryId: ENTRY } });
    });

    it("refuses a category that isn't rent, a missing landlord and a missing rate", async () => {
      tables.accounts = [{ id: uid(90), code: "6020" }, { id: RENT_TAX, code: "4220" }];
      expect(await recordPlainDraft(plain({ rentTax: "withheld" }))).toEqual({ ok: false, code: "invalid" });
      tables.accounts = [{ id: EXPENSE, code: "6020" }, { id: RENT_TAX, code: "4220" }];
      expect(await recordPlainDraft(plain({ rentTax: "withheld", partnerId: null, vatCodeId: null }))).toEqual({ ok: false, code: "supplier" });
      tables.tax_rates = [];
      expect(await recordPlainDraft(plain({ rentTax: "withheld" }))).toEqual({ ok: false, code: "KX003" });
      expect(await recordPlainDraft(plain({ rentTax: "maybe" }))).toEqual({ ok: false, code: "invalid" });
      expect(rpcCalls).toEqual([]);
    });
  });

  it.each(["KX004", "KX005", "KX013", "KX010"])("passes on %s, and refreshes nothing", async (code) => {
    rpcAnswers.record_draft = [fail(code), fail(code)];
    expect(await recordDraft(draft({ id: DRAFT }))).toEqual({ ok: false, code });
    expect(await recordPlainDraft(plain())).toEqual({ ok: false, code });
    expect(rpcCalls.every(({ fn }) => fn === "record_draft")).toBe(true);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("needs the form's id, a balance and the right VAT before it asks the database", async () => {
    expect(await recordDraft(draft())).toEqual({ ok: false, code: "invalid" });
    expect(await recordPlainDraft(plain({ id: null }))).toEqual({ ok: false, code: "invalid" });
    expect(await recordDraft(draft({ id: DRAFT, lines: [line(), line({ accountId: CASH, debit: "0.00", credit: "1.00" })] }))).toEqual({ ok: false, code: "KX001" });
    expect(await recordDraft(draft({ id: DRAFT, lines: [line({ vatCodeId: IN_18, vatRole: "base" }),
      line({ accountId: VAT_IN, debit: "5.00", vatCodeId: IN_18, vatRole: "tax" }), line({ accountId: CASH, debit: "0.00", credit: "105.00" })] })))
      .toEqual({ ok: false, code: "vat" });
    expect(rpcCalls).toEqual([]);
  });
});

describe("postDraft", () => {
  it("posts through post_draft with only the draft id and returns the entry id", async () => {
    rpcAnswers.post_draft = [ok(ENTRY)];
    expect(await postDraft({ draftId: DRAFT })).toEqual({ ok: true, data: { entryId: ENTRY } });
    expect(rpcCalls).toEqual([{ fn: "post_draft", args: { p_draft_id: DRAFT } }]);
    expect(revalidatePath).toHaveBeenCalled();
  });

  it("posting the same draft twice: the second call is KX010", async () => {
    rpcAnswers.post_draft = [ok(ENTRY), fail("KX010")];
    expect((await postDraft({ draftId: DRAFT })).ok).toBe(true);
    expect(await postDraft({ draftId: DRAFT })).toEqual({ ok: false, code: "KX010" });
  });

  it("an owner-role user gets KX006", async () => {
    rpcAnswers.post_draft = [fail("KX006")];
    expect(await postDraft({ draftId: DRAFT })).toEqual({ ok: false, code: "KX006" });
  });

  it.each([
    ["a sealed month", "KX004"],
    ["a month with no period", "KX005"],
    ["a filed VAT month", "KX013"],
    ["an unbalanced draft", "KX001"],
  ])("passes on the database's answer for %s", async (_name, code) => {
    rpcAnswers.post_draft = [fail(code)];
    expect(await postDraft({ draftId: DRAFT })).toEqual({ ok: false, code });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses an id that is not a uuid without asking the database", async () => {
    expect(await postDraft({ draftId: "draft-4" })).toEqual({ ok: false, code: "invalid" });
    expect(rpcCalls).toEqual([]);
  });
});

describe("approveDrafts", () => {
  const [A, B, C] = [uid(501), uid(502), uid(503)];

  it("sends the ids once each to approve_drafts and counts what posted", async () => {
    rpcAnswers.approve_drafts = [ok([])];
    expect(await approveDrafts({ draftIds: [A, B, A] })).toEqual({ ok: true, data: { posted: 2, notPosted: [] } });
    expect(rpcCalls).toEqual([{ fn: "approve_drafts", args: { p_draft_ids: [A, B] } }]);
    expect(revalidatePath).toHaveBeenCalledWith("/approve");
  });

  it("one bad draft doesn't block the others: it comes back with its code and stays unposted", async () => {
    rpcAnswers.approve_drafts = [ok([{ draft_id: B, code: "KX014" }])];
    expect(await approveDrafts({ draftIds: [A, B, C] }))
      .toEqual({ ok: true, data: { posted: 2, notPosted: [{ draftId: B, code: "KX014" }] } });
  });

  it("a second click posts nothing again: KX010 on a posted draft counts as done", async () => {
    rpcAnswers.approve_drafts = [ok([{ draft_id: A, code: "KX010" }])];
    tables.entry_drafts = [{ id: A, status: "posted" }];
    expect(await approveDrafts({ draftIds: [A] })).toEqual({ ok: true, data: { posted: 1, notPosted: [] } });
  });

  it("KX010 on a draft rejected meanwhile (the owner said Jo) is not counted as posted", async () => {
    rpcAnswers.approve_drafts = [ok([{ draft_id: B, code: "KX010" }])];
    tables.entry_drafts = [{ id: B, status: "rejected" }];
    expect(await approveDrafts({ draftIds: [A, B] }))
      .toEqual({ ok: true, data: { posted: 1, notPosted: [{ draftId: B, code: "rejected" }] } });
  });

  it("an owner gets KX006 for every draft, so nothing counts as posted", async () => {
    rpcAnswers.approve_drafts = [ok([{ draft_id: A, code: "KX006" }, { draft_id: B, code: "KX006" }])];
    const result = await approveDrafts({ draftIds: [A, B] });
    expect(result).toEqual({ ok: true, data: { posted: 0, notPosted: [{ draftId: A, code: "KX006" }, { draftId: B, code: "KX006" }] } });
  });

  it.each([
    ["no ids", { draftIds: [] }],
    ["a bad id", { draftIds: [A, "x"] }],
    ["too many ids", { draftIds: Array.from({ length: 201 }, (_, i) => uid(1000 + i)) }],
    ["no list", { draftIds: A }],
  ])("refuses %s without calling the database", async (_name, input) => {
    expect(await approveDrafts(input)).toEqual({ ok: false, code: "invalid" });
    expect(rpcCalls).toEqual([]);
  });
});

describe("rejectDraft", () => {
  it("calls reject_draft with the draft id", async () => {
    rpcAnswers.reject_draft = [ok(null)];
    expect(await rejectDraft({ draftId: DRAFT })).toEqual({ ok: true, data: null });
    expect(rpcCalls).toEqual([{ fn: "reject_draft", args: { p_draft_id: DRAFT } }]);
  });

  it("a draft that is already posted comes back as the database's error", async () => {
    rpcAnswers.reject_draft = [fail("KX010")];
    expect(await rejectDraft({ draftId: DRAFT })).toEqual({ ok: false, code: "KX010" });
  });
});

describe("reverseEntry", () => {
  const input = (over: Record<string, unknown> = {}) => ({ entryId: ENTRY, entryDate: "2026-11-24", reason: "Shuma e gabuar", ...over });

  it("calls reverse_entry as the user with the date and the reason, and returns the new entry", async () => {
    rpcAnswers.reverse_entry = [ok(uid(601))];
    expect(await reverseEntry(input())).toEqual({ ok: true, data: { entryId: uid(601) } });
    expect(rpcCalls).toEqual([{ fn: "reverse_entry", args: { p_entry_id: ENTRY, p_entry_date: "2026-11-24", p_reason: "Shuma e gabuar" } }]);
    expect(revalidatePath).toHaveBeenCalledWith("/journal");
  });

  it("needs a reason, a real date and an entry id, and never calls the database without them", async () => {
    for (const bad of [{ reason: "" }, { reason: "   " }, { reason: undefined }, { entryDate: "2026-02-30" }, { entryDate: "" }, { entryId: "nope" }]) {
      expect(await reverseEntry(input(bad))).toEqual({ ok: false, code: "invalid" });
    }
    expect(await reverseEntry(null)).toEqual({ ok: false, code: "invalid" });
    expect(rpcCalls).toEqual([]);
  });

  it("refuses when nobody is signed in", async () => {
    signedIn = false;
    expect(await reverseEntry(input())).toEqual({ ok: false, code: "signedOut" });
    expect(rpcCalls).toEqual([]);
  });

  it("passes the database's codes on: closed month, no period, role, already reversed", async () => {
    for (const code of ["KX004", "KX005", "KX006", "KX010"] as const) {
      rpcAnswers.reverse_entry = [fail(code)];
      expect(await reverseEntry(input())).toEqual({ ok: false, code });
    }
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("hides the text of an error that is not a KX code", async () => {
    rpcAnswers.reverse_entry = [fail("connection refused")];
    expect(await reverseEntry(input())).toEqual({ ok: false, code: "failed" });
  });
});
