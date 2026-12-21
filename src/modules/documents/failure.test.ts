// Why a document couldn't be read, and the questions about a draft (#389).
import { describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import { failureKey, getFailedDocument, readFailures } from "./failure";
import { draftQuestions, waitingQuestion, type DraftRequestRow } from "./questions";

// Every code the reading service writes (services/ai), and one it doesn't.
const CODES = ["document_missing", "daily_limit", "download_failed", "api_error", "truncated", "schema_invalid", "no_output", "refused",
  "unsupported_type", "pdf_encrypted", "pdf_unreadable", "image_too_large", "image_unreadable", "empty_file", "file_too_large",
  "too_many_pages", "no_default_category", "no_posting_account", "internal_error", "worker_lost", "toString"];

function fakeDb(tables: Record<string, unknown>) {
  const asked: unknown[] = [];
  const from = vi.fn((table: string) => {
    const query: Record<string, unknown> = { then: (resolve: (v: unknown) => unknown) => resolve({ data: tables[table], error: null }) };
    for (const m of ["select", "eq", "order"]) query[m] = () => query;
    query.in = (_column: string, ids: unknown) => { asked.push(ids); return query; };
    query.maybeSingle = async () => ({ data: tables[table] ?? null, error: null });
    return query;
  });
  return { db: { from } as never, from, asked };
}

describe("failed documents", () => {
  it("has one plain sentence for every code, in both languages, and never shows the code", () => {
    for (const code of CODES) {
      const key = failureKey(code);
      for (const text of [sq[key], en[key]]) { expect(text).toMatch(/\.$/); expect(text).not.toContain(code); }
    }
    expect(sq[failureKey("pdf_encrypted")]).toContain("fjalëkalim");
    expect(failureKey("toString")).toBe("business.documents.failed.service");
  });

  it("reads the last job of the rejected documents only; one rejected with \"Jo\" didn't fail", async () => {
    const { db, asked } = fakeDb({ jobs: [
      { target_id: "a", status: "failed", error_code: "pdf_encrypted" }, { target_id: "a", status: "failed", error_code: "api_error" },
      { target_id: "b", status: "done", error_code: null }, { target_id: "b", status: "failed", error_code: "api_error" },
    ] });
    const rows = [{ id: "a", status: "rejected" }, { id: "b", status: "rejected" }, { id: "c", status: "reading" }];
    expect([...await readFailures(db, rows)]).toEqual([["a", "pdf_encrypted"]]);
    expect(asked).toEqual([["a", "b"]]);
  });

  it("asks for no jobs when nothing was rejected, and in parts of 100 for a long list", async () => {
    const none = fakeDb({ jobs: [] });
    await readFailures(none.db, [{ id: "a", status: "done" }]);
    expect(none.from).not.toHaveBeenCalled();
    const many = fakeDb({ jobs: [] });
    await readFailures(many.db, Array.from({ length: 101 }, (_, i) => ({ id: String(i), status: "rejected" })));
    expect(many.asked.map((ids) => (ids as string[]).length)).toEqual([100, 1]);
  });

  it("gives the expense form only a document of the company that failed", async () => {
    const company = { id: "c1" } as never;
    const doc = { id: "a", file_name: "kupon.pdf", status: "rejected" };
    const failed = fakeDb({ documents: doc, jobs: [{ target_id: "a", status: "failed", error_code: "refused" }] });
    expect(await getFailedDocument({ db: failed.db, company }, "a")).toEqual({ id: "a", fileName: "kupon.pdf" });
    expect(await getFailedDocument({ db: failed.db, company }, null)).toBeNull();
    expect(await getFailedDocument({ db: fakeDb({ documents: { ...doc, status: "done" } }).db, company }, "a")).toBeNull();
    expect(await getFailedDocument({ db: fakeDb({}).db, company }, "a")).toBeNull();
  });
});

describe("questions about a draft", () => {
  const row = (over: Partial<DraftRequestRow>): DraftRequestRow => ({ status: "open", note: "Për çka ishte?", answer: null, document_id: null, created_at: "2026-12-02", ...over });
  const draft = { grp: "decide", question: null, description: "Pagesë" };

  it("lists them oldest first, without the cancelled ones", () => {
    expect(draftQuestions([row({}), row({ status: "cancelled" }), row({ status: "fulfilled", note: "A", answer: "B", created_at: "2026-12-01" })])).toEqual([
      { question: "A", answer: "B", documentId: null, waiting: false },
      { question: "Për çka ishte?", answer: null, documentId: null, waiting: true },
    ]);
    expect(draftQuestions(null)).toEqual([]);
  });

  it("waits for the owner: the accountant's open question, else the AI's own until it is answered", () => {
    expect(waitingQuestion(draft)).toBeNull();
    expect(waitingQuestion({ ...draft, requests: [row({})] })).toBe("Për çka ishte?");
    expect(waitingQuestion({ ...draft, grp: "ask_owner" })).toBe("Pagesë");
    expect(waitingQuestion({ ...draft, grp: "ask_owner", question: "Çka është?" })).toBe("Çka është?");
    expect(waitingQuestion({ ...draft, grp: "ask_owner", requests: [row({ status: "fulfilled", answer: "Qira" })] })).toBeNull();
  });
});
