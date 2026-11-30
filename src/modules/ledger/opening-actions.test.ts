import { beforeEach, describe, expect, it, vi } from "vitest";
import { BANK, CASH, COMPANY, PAYABLES, POSTING_ROWS, RECEIVABLES, uid } from "./test-data";

const CAPITAL = uid(99);
const DRAFT = uid(500);
const ENTRY = uid(600);

// A fake Supabase client: each table answers with the rows set in the test; filters are accepted and ignored.
let signedIn = true;
let role: string | null = "admin";
let tables: Record<string, unknown[]> = {};

function from(table: string) {
  const rows = () => (table === "company_members" ? (role ? [{ role }] : []) : (tables[table] ?? []));
  const chain = {
    select: () => chain, eq: () => chain, in: () => chain, order: () => chain, limit: () => chain,
    maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => unknown) => resolve({ data: rows(), error: null }),
  };
  return chain;
}

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: signedIn ? { id: "user-1" } : null } }) }, from }),
}));
const saveDraft = vi.fn();
const postDraft = vi.fn();
const rejectDraft = vi.fn();
vi.mock("./actions", () => ({
  saveDraft: (i: unknown) => saveDraft(i), postDraft: (i: unknown) => postDraft(i), rejectDraft: (i: unknown) => rejectDraft(i),
}));

const { postOpeningBalances } = await import("./opening-actions");

type Line = { accountId: string; debit: string; credit: string };
const form = (over: Record<string, unknown> = {}) => ({
  companyId: COMPANY, description: "Gjendja fillestare", amounts: { bank: "5000.00", cash: "500.00" }, ...over,
});

beforeEach(() => {
  signedIn = true;
  role = "admin";
  tables = {
    journal_entries: [],
    periods: [{ year: 2026, month: 1 }],
    posting_accounts: POSTING_ROWS,
    accounts: [{ id: CAPITAL }],
  };
  saveDraft.mockReset().mockResolvedValue({ ok: true, data: { draftId: DRAFT } });
  postDraft.mockReset().mockResolvedValue({ ok: true, data: { entryId: ENTRY } });
  rejectDraft.mockReset().mockResolvedValue({ ok: true, data: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("postOpeningBalances", () => {
  it("saves one opening draft on the first day of the first open month, then posts it", async () => {
    expect(await postOpeningBalances(form())).toEqual({ ok: true, data: { entryId: ENTRY } });
    expect(saveDraft).toHaveBeenCalledOnce();
    const draft = saveDraft.mock.calls[0][0];
    expect(draft).toMatchObject({ companyId: COMPANY, entryDate: "2026-01-01", source: "opening", id: null });
    expect(draft.lines.map((l: Line) => [l.accountId, l.debit, l.credit])).toEqual([
      [BANK, "5000.00", "0.00"],
      [CASH, "500.00", "0.00"],
      [CAPITAL, "0.00", "5500.00"],
    ]);
    expect(postDraft).toHaveBeenCalledWith({ draftId: DRAFT });
  });

  it("refuses when an opening entry is already in force", async () => {
    tables.journal_entries = [{ id: uid(7), entry_no: "H-1", entry_date: "2026-01-01", description: "x", reversal_of: null }];
    expect(await postOpeningBalances(form())).toEqual({ ok: false, code: "exists" });
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it("refuses zero-only input before anything is saved", async () => {
    expect(await postOpeningBalances(form({ amounts: { bank: "0", cash: "" } }))).toEqual({ ok: false, code: "noAmounts" });
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it("refuses a role that is not admin or accountant", async () => {
    role = "owner";
    expect(await postOpeningBalances(form())).toEqual({ ok: false, code: "KX006" });
    role = null;
    expect(await postOpeningBalances(form())).toEqual({ ok: false, code: "KX006" });
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it("refuses a signed-out user and a bad amount", async () => {
    signedIn = false;
    expect(await postOpeningBalances(form())).toEqual({ ok: false, code: "signedOut" });
    signedIn = true;
    expect(await postOpeningBalances(form({ amounts: { bank: "abc" } }))).toEqual({ ok: false, code: "KX007" });
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it("refuses when the company has no open month", async () => {
    tables.periods = [];
    expect(await postOpeningBalances(form())).toEqual({ ok: false, code: "KX005" });
  });

  it("rejects the draft when posting fails, so none is left behind", async () => {
    postDraft.mockResolvedValue({ ok: false, code: "KX004" });
    expect(await postOpeningBalances(form())).toEqual({ ok: false, code: "KX004" });
    expect(rejectDraft).toHaveBeenCalledWith({ draftId: DRAFT });
  });

  it("passes on a refused draft without posting", async () => {
    saveDraft.mockResolvedValue({ ok: false, code: "KX003" });
    expect(await postOpeningBalances(form())).toEqual({ ok: false, code: "KX003" });
    expect(postDraft).not.toHaveBeenCalled();
  });

  it("books receivables and payables on their own sides", async () => {
    await postOpeningBalances(form({ amounts: { bank: "1000", receivables: "250.50", payables: "400" } }));
    const lines = saveDraft.mock.calls[0][0].lines as Line[];
    expect(lines.find((l) => l.accountId === RECEIVABLES)).toMatchObject({ debit: "250.50", credit: "0.00" });
    expect(lines.find((l) => l.accountId === PAYABLES)).toMatchObject({ debit: "0.00", credit: "400.00" });
    expect(lines.find((l) => l.accountId === CAPITAL)).toMatchObject({ credit: "850.50" });
  });
});
