import { describe, expect, it, vi } from "vitest";

// "Po" goes through the ledger's postDraft; here it only records what it was given.
const postDraft = vi.fn(async (input: { draftId: string }) => ({ ok: true as const, data: { entryId: `entry-of-${input.draftId}` } }));
vi.mock("../ledger", () => ({ postDraft }));
vi.mock("../../lib/supabase/server", () => ({ createClient: async () => ({}) }));

const { addError, createSupabaseStore, toCard } = await import("./supabase-store");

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
      vat: null,
      entryDate: "2026-11-03",
      question: "Fatura e qirasë, 120,00 €?",
      changed: false,
      reason: "E njëjta qira si muajin e kaluar.",
      confidence: 88,
      grp: "decide",
      hasLines: true,
    });
  });

  it("uses the description without a partner, and no confidence without one", () => {
    const card = toCard({ ...draftRow, partner: null, reason: null, lines: [{ debit: "5.00", confidence: null }] } as never);
    expect(card).toMatchObject({ partnerName: "Qiraja", reason: "", confidence: null, amount: "5.00", hasLines: true });
    expect(toCard({ ...draftRow, lines: [] } as never)).toMatchObject({ amount: "0.00", vat: null, hasLines: false });
  });

  it("shows the VAT of the tax lines: 100.00 + 18.00 is 118.00 with VAT 18.00", () => {
    const lines = [
      { debit: "100.00", credit: "0.00", vat_role: "base", confidence: null },
      { debit: "18.00", credit: "0.00", vat_role: "tax", confidence: null },
      { debit: "0.00", credit: "118.00", vat_role: null, confidence: null },
    ];
    expect(toCard({ ...draftRow, lines } as never)).toMatchObject({ amount: "118.00", vat: "18.00" });
  });
});

describe("addError", () => {
  it("turns add_document's errors into the module's codes", () => {
    expect(addError({ code: "23505" })).toEqual({ ok: false, code: "duplicate" });
    expect(addError({ code: "23514" })).toEqual({ ok: false, code: "fileType" });
    expect(addError({ code: "P0002" })).toEqual({ ok: false, code: "notFound" });
    expect(addError({ code: "P0001", message: "KX006" })).toEqual({ ok: false, code: "notFound" });
  });

  it("throws on anything else, so the action answers \"failed\"", () => {
    expect(() => addError({ code: "08006", message: "connection lost" })).toThrow("add_document failed (08006)");
  });
});

describe("the Supabase documents store", () => {
  it("asks only for the company's open AI drafts that aren't safe, with amounts as text", async () => {
    const fake = fakeClient({ data: [draftRow], error: null });
    const cards = await createSupabaseStore({ client: fake.client }).listQuestions(C);
    expect(cards.map((c) => c.amount)).toEqual(["120.00"]);
    expect(fake.calls).toContainEqual(["from", "entry_drafts"]);
    expect(fake.calls).toContainEqual(["eq", "company_id", C]);
    expect(fake.calls).toContainEqual(["eq", "status", "draft"]);
    expect(fake.calls).toContainEqual(["eq", "source", "ai"]);
    expect(fake.calls).toContainEqual(["in", "grp", ["decide", "ask_owner"]]);
    const select = fake.calls.find((c) => c[0] === "select")?.[1] as string;
    expect(select).toContain("debit::text");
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
    expect(await createSupabaseStore({ client: fake.client }).addDocument(doc)).toEqual({ ok: true });
    expect(fake.calls).toContainEqual(["rpc", "add_document", { p_company_id: C, p_document_id: "doc1", p_file_name: "a.pdf", p_file_sha256: "a".repeat(64) }]);

    const dup = fakeClient({ data: null, error: null }, { add_document: { data: null, error: { code: "23505" } } });
    expect(await createSupabaseStore({ client: dup.client }).addDocument(doc)).toEqual({ ok: false, code: "duplicate" });
  });

  it("posts through the ledger's postDraft with the draft id only", async () => {
    const fake = fakeClient({ data: null, error: null });
    expect(await createSupabaseStore({ client: fake.client }).postDraft("d1")).toEqual({ ok: true, data: { entryId: "entry-of-d1" } });
    expect(postDraft).toHaveBeenCalledWith({ draftId: "d1" });
  });
});
