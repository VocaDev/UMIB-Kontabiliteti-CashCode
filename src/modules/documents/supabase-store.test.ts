import { describe, expect, it, vi } from "vitest";

// "Po" goes through the ledger's postDraft; here it only records what it was given.
const postDraft = vi.fn(async (input: { draftId: string }) => ({ ok: true as const, data: { entryId: `entry-of-${input.draftId}` } }));
const rejectDraft = vi.fn(async () => ({ ok: true as const, data: null }));
vi.mock("../ledger", () => ({ postDraft, rejectDraft }));
vi.mock("../../lib/supabase/server", () => ({ createClient: async () => ({}) }));

const { addError, createSupabaseStore, DRAFT_SELECT, parseCheck, toCard } = await import("./supabase-store");

const C = "11111111-1111-4111-8111-111111111111";

/** A fake client: every query records its calls and returns `result`; rpc answers from `rpc`. */
function fakeClient(result: { data: unknown; error: unknown }, rpc: Record<string, { data: unknown; error: unknown }> = {}) {
  const calls: unknown[][] = [];
  const query: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "order", "limit"]) {
    query[m] = (...args: unknown[]) => {
      calls.push([m, ...args]);
      return query;
    };
  }
  query.then = (resolve: (v: unknown) => void) => resolve(result);
  const db = {
    from: (table: string) => {
      calls.push(["from", table]);
      return query;
    },
    rpc: async (name: string, args: unknown) => {
      calls.push(["rpc", name, args]);
      return rpc[name] ?? { data: null, error: null };
    },
  };
  return { calls, client: async () => db as never };
}

const draftRow = {
  id: "d1",
  company_id: C,
  document_id: "doc1",
  entry_date: "2026-11-03",
  description: "Qiraja",
  question: "Fatura e qirasë, 120,00 €?",
  changed: false,
  reason: "E njëjta qira si muajin e kaluar.",
  grp: "decide",
  partner: { name: "Pronat Gashi SH.P.K." },
  lines: [
    { debit: "101.69", confidence: "0.960" },
    { debit: "18.31", confidence: "0.880" },
    { debit: "0.00", confidence: null },
  ],
};

describe("toCard", () => {
  it("adds the debits in cents and takes the least sure line", () => {
    expect(toCard(draftRow as never)).toEqual({
      id: "d1",
      companyId: C,
      documentId: "doc1",
      partnerName: "Pronat Gashi SH.P.K.",
      amount: "120.00",
      entryDate: "2026-11-03",
      question: "Fatura e qirasë, 120,00 €?",
      changed: false,
      reason: "E njëjta qira si muajin e kaluar.",
      confidence: 88,
      grp: "decide",
      hasLines: true,
      canChange: true,
      lines: [
        { accountCode: "", accountNameSq: "", accountNameEn: null, debit: "101.69", credit: "0.00", vatCode: null },
        { accountCode: "", accountNameSq: "", accountNameEn: null, debit: "18.31", credit: "0.00", vatCode: null },
        { accountCode: "", accountNameSq: "", accountNameEn: null, debit: "0.00", credit: "0.00", vatCode: null },
      ],
      warnings: [],
      lastEntries: [],
    });
  });

  it("gives \"Ndrysho\" the lines in line order, with their account and VAT code", () => {
    const lines = [
      { line_no: 2, debit: "0.00", credit: "118.00", confidence: null, account: { code: "4010", name_sq: "Furnitorët", name_en: "Suppliers" }, vat: null },
      { line_no: 1, debit: "118.00", credit: "0.00", confidence: null, account: { code: "6600", name_sq: "Materiale zyre", name_en: null }, vat: { code: "in_18" } },
    ];
    expect(toCard({ ...draftRow, lines } as never).lines).toEqual([
      { accountCode: "6600", accountNameSq: "Materiale zyre", accountNameEn: null, debit: "118.00", credit: "0.00", vatCode: "in_18" },
      { accountCode: "4010", accountNameSq: "Furnitorët", accountNameEn: "Suppliers", debit: "0.00", credit: "118.00", vatCode: null },
    ]);
  });

  it("uses the description without a partner, and no confidence without one", () => {
    const card = toCard({ ...draftRow, partner: null, reason: null, lines: [{ debit: "5.00", confidence: null }] } as never);
    expect(card).toMatchObject({ partnerName: "Qiraja", reason: "", confidence: null, amount: "5.00", hasLines: true });
    expect(toCard({ ...draftRow, lines: [] } as never)).toMatchObject({ amount: "0.00", hasLines: false });
    // A Z report has no lines either, but isn't a purchase the plain form could hold.
    expect(toCard({ ...draftRow, lines: [], unbalanced_reason: "amounts_missing" } as never).canChange).toBe(true);
    expect(toCard({ ...draftRow, lines: [], unbalanced_reason: "z_report_not_supported" } as never).canChange).toBe(false);
    expect(toCard({ ...draftRow, lines: [], unbalanced_reason: "z_report_not_supported" } as never).zReport).toBe(true);
    // Two rates in the VAT summary the AI read: the plain form would lose one.
    expect(toCard({ ...draftRow, lines: [], unbalanced_reason: "totals_mismatch", rates: [{ vat_rate: "18" }, { vat_rate: "8" }] } as never).canChange).toBe(false);
    // The same two rates on the bill's lines, when it has no summary.
    expect(toCard({ ...draftRow, lines: [], unbalanced_reason: "totals_mismatch", rates: [], line_items: [{ vat_rate: "18" }, { vat_rate: "8" }] } as never).canChange).toBe(false);
  });

  it("reads why the AI left no lines and the rates it read, for Dokumentet and Për miratim alike", () => {
    // The fields are optional in DraftRow, so only this test notices if the select loses them.
    expect(DRAFT_SELECT).toContain("unbalanced_reason");
    expect(DRAFT_SELECT).toContain("rates:ai_fields->fields->totals_by_rate");
    expect(DRAFT_SELECT).toContain("line_items:ai_fields->fields->line_items");
  });
});

describe("parseCheck", () => {
  it("reads draft_check's warnings and the supplier's last entries", () => {
    const check = parseCheck({
      warnings: [
        { code: "duplicate", entry_no: "RK-2026-0012", entry_date: "2026-10-05" },
        { code: "vat_rate", category: "Rryma", expected: "reduced", found: ["standard"] },
        { code: "no_nui", supplier: "Rryma KESCO" },
        { code: "unusual_amount", total: "354.00", usual: "98.33" },
      ],
      last_entries: [{ entry_no: "RK-2026-0013", entry_date: "2026-10-08", total: "59.00", account_code: "6600", account_name_sq: "Materiale zyre", account_name_en: null }],
    });
    expect(check.warnings).toEqual([
      { code: "duplicate", entryNo: "RK-2026-0012", entryDate: "2026-10-05" },
      { code: "vat_rate", category: "Rryma", expected: "reduced", found: ["standard"] },
      { code: "no_nui", supplier: "Rryma KESCO" },
      { code: "unusual_amount", total: "354.00", usual: "98.33" },
    ]);
    expect(check.lastEntries).toEqual([
      { entryNo: "RK-2026-0013", entryDate: "2026-10-08", total: "59.00", accountCode: "6600", accountNameSq: "Materiale zyre", accountNameEn: null },
    ]);
  });

  it("leaves out what it doesn't know, never half a warning", () => {
    const check = parseCheck({
      warnings: [{ code: "something_new" }, { code: "vat_rate", category: "Rryma", expected: null, found: ["19%"] }, { code: "no_nui" }, "x"],
      last_entries: [{ entry_no: "RK-1" }],
    });
    expect(check).toEqual({ warnings: [], lastEntries: [] });
    expect(parseCheck(null)).toEqual({ warnings: [], lastEntries: [] });
    expect(parseCheck({ warnings: [{ code: "duplicate" }] }).warnings).toEqual([{ code: "duplicate", entryNo: null, entryDate: null }]);
  });
});

describe("addError", () => {
  it("turns add_document's errors into the module's codes", () => {
    expect(addError({ code: "23505" })).toEqual({ ok: false, code: "duplicate" });
    expect(addError({ code: "23514" })).toEqual({ ok: false, code: "fileType" });
    expect(addError({ code: "P0002" })).toEqual({ ok: false, code: "notFound" });
    expect(addError({ code: "P0001", message: "KX006" })).toEqual({ ok: false, code: "notFound" });
    expect(addError({ code: "P0001", message: "KX023" })).toEqual({ ok: false, code: "tooMany" });
  });

  it("throws on anything else, so the action answers \"failed\"", () => {
    expect(() => addError({ code: "08006", message: "connection lost" })).toThrow("add_document failed (08006)");
  });
});

describe("the Supabase documents store", () => {
  it("asks for the company's open AI drafts, the safe ones too, with amounts as text", async () => {
    const fake = fakeClient({ data: [draftRow], error: null });
    const cards = await createSupabaseStore({ client: fake.client }).listQuestions(C);
    expect(cards.map((c) => c.amount)).toEqual(["120.00"]);
    expect(fake.calls).toContainEqual(["from", "entry_drafts"]);
    expect(fake.calls).toContainEqual(["eq", "company_id", C]);
    expect(fake.calls).toContainEqual(["eq", "status", "draft"]);
    expect(fake.calls).toContainEqual(["eq", "source", "ai"]);
    expect(fake.calls).toContainEqual(["in", "grp", ["safe", "decide", "ask_owner"]]);
    const select = fake.calls.find((c) => c[0] === "select")?.[1] as string;
    expect(select).toContain("debit::text");
    expect(select).toContain("credit::text");
  });

  it("runs draft_check for each draft and puts its warnings on the card", async () => {
    const check = { warnings: [{ code: "no_nui", supplier: "Pronat Gashi" }], last_entries: [] };
    const fake = fakeClient({ data: [draftRow], error: null }, { draft_check: { data: check, error: null } });
    const [card] = await createSupabaseStore({ client: fake.client }).listQuestions(C);
    expect(fake.calls).toContainEqual(["rpc", "draft_check", { p_draft_id: "d1" }]);
    expect(card.warnings).toEqual([{ code: "no_nui", supplier: "Pronat Gashi" }]);

    const failing = fakeClient({ data: [draftRow], error: null }, { draft_check: { data: null, error: { code: "P0001", message: "KX006" } } });
    await expect(createSupabaseStore({ client: failing.client }).listQuestions(C)).rejects.toThrow("draft_check failed (P0001)");
  });

  it("lists the company's documents, newest first", async () => {
    const row = { id: "doc1", company_id: C, file_name: "a.pdf", mime_type: "application/pdf", size_bytes: "2048", status: "reading", created_at: "2026-11-03T09:00:00Z" };
    const fake = fakeClient({ data: [row], error: null });
    expect(await createSupabaseStore({ client: fake.client }).listDocuments(C)).toEqual([
      { id: "doc1", companyId: C, fileName: "a.pdf", mimeType: "application/pdf", sizeBytes: 2048, status: "reading", uploadedAt: "2026-11-03T09:00:00Z" },
    ]);
    expect(fake.calls).toContainEqual(["order", "created_at", { ascending: false }]);
  });

  it("throws a read error without its details, so the page shows the error page", async () => {
    const fake = fakeClient({ data: null, error: { code: "42501", message: "secret details" } });
    await expect(createSupabaseStore({ client: fake.client }).listDocuments(C)).rejects.toThrow("documents read failed (42501)");
  });

  it("gives an upload path {companyId}/{documentId} in the documents bucket, only to members", async () => {
    const member = fakeClient({ data: null, error: null }, { company_role: { data: "owner", error: null } });
    const prepared = await createSupabaseStore({ client: member.client }).prepareUpload(C);
    expect(prepared?.target).toEqual({ bucket: "documents", path: `${C}/${prepared?.id}` });
    expect(prepared?.id).toMatch(/^[0-9a-f-]{36}$/);

    const outsider = fakeClient({ data: null, error: null }, { company_role: { data: null, error: null } });
    expect(await createSupabaseStore({ client: outsider.client }).prepareUpload(C)).toBeNull();
  });

  it("adds the document through add_document with the file's hash", async () => {
    const fake = fakeClient({ data: null, error: null }, { add_document: { data: "doc1", error: null } });
    const doc = { companyId: C, id: "doc1", fileName: "a.pdf", fileSha256: "a".repeat(64) };
    expect(await createSupabaseStore({ client: fake.client }).addDocument(doc)).toEqual({ ok: true, documentId: "doc1" });
    // The same file as a failed document: add_document gives back that one (#389).
    const again = fakeClient({ data: null, error: null }, { add_document: { data: "doc0", error: null } });
    expect(await createSupabaseStore({ client: again.client }).addDocument(doc)).toEqual({ ok: true, documentId: "doc0" });
    expect(fake.calls).toContainEqual(["rpc", "add_document", { p_company_id: C, p_document_id: "doc1", p_file_name: "a.pdf", p_file_sha256: "a".repeat(64) }]);

    const dup = fakeClient({ data: null, error: null }, { add_document: { data: null, error: { code: "23505" } } });
    expect(await createSupabaseStore({ client: dup.client }).addDocument(doc)).toEqual({ ok: false, code: "duplicate" });
  });

  it("retries a failed document through retry_document, and says why it can't (#389)", async () => {
    const retry = (error: unknown) => createSupabaseStore({ client: fakeClient({ data: null, error: null }, { retry_document: { data: null, error } }).client }).retryDocument("doc1");
    expect(await retry(null)).toEqual({ ok: true });
    expect(await retry({ code: "P0001", message: "KX010" })).toEqual({ ok: false, code: "notFailed" });
    expect(await retry({ code: "P0001", message: "KX006" })).toEqual({ ok: false, code: "notFound" });
    await expect(retry({ code: "57014", message: "timeout" })).rejects.toThrow("retry_document failed (57014)");
  });

  it("posts through the ledger's postDraft with the draft id only", async () => {
    const fake = fakeClient({ data: null, error: null });
    expect(await createSupabaseStore({ client: fake.client }).postDraft("d1")).toEqual({ ok: true, data: { entryId: "entry-of-d1" } });
    expect(postDraft).toHaveBeenCalledWith({ draftId: "d1" });
  });

  it("says \"Jo\" through the ledger's rejectDraft with the draft id only", async () => {
    const fake = fakeClient({ data: null, error: null });
    expect(await createSupabaseStore({ client: fake.client }).rejectDraft("d1")).toEqual({ ok: true, data: null });
    expect(rejectDraft).toHaveBeenCalledWith({ draftId: "d1" });
  });
});
