import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { canAskClient, getBankMatching, safeSuggestion, type Suggestion } from "./matching";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [COMPANY, ACCOUNT, STATEMENT, BATCH, OPEN, DONE] = [id(1), id(2), id(3), id(4), id(5), id(6)];

const s = (grp: "safe" | "decide"): Suggestion => ({ kind: "invoice", invoiceId: id(9), entryId: null, documentNo: "SH-1", partnerName: null, grp });

describe("safeSuggestion", () => {
  it("is the one safe suggestion of an open line, and nothing else", () => {
    expect(safeSuggestion({ reconciled: false, waiting: false, suggestions: [s("safe")] })).toEqual(s("safe"));
    expect(safeSuggestion({ reconciled: false, waiting: false, suggestions: [s("decide")] })).toBeNull();
    expect(safeSuggestion({ reconciled: false, waiting: false, suggestions: [s("safe"), s("decide")] })).toBeNull();
    expect(safeSuggestion({ reconciled: false, waiting: false, suggestions: [] })).toBeNull();
    expect(safeSuggestion({ reconciled: true, waiting: false, suggestions: [s("safe")] })).toBeNull();
    // The client was asked about it (#355): only a person links it, not "Prano të sigurtat".
    expect(safeSuggestion({ reconciled: false, waiting: true, suggestions: [s("safe")] })).toBeNull();
  });
});

const QUESTION = { question: "Për çfarë ishte?", asked_at: "2026-11-03T09:00:00Z", answer: null, answered_at: null };

describe("getBankMatching", () => {
  let members: unknown[] = [];
  const calls: { path: string; params: URLSearchParams }[] = [];
  const db = createClient("https://test.kontix.invalid", "test-key", {
    global: {
      fetch: async (url) => {
        const { pathname, searchParams } = new URL(String(url));
        calls.push({ path: pathname, params: searchParams });
        const rows: Record<string, unknown[]> = {
          bank_reconciliation: [{ bank_account_id: ACCOUNT, bank_name: "ProCredit", account_id: id(10), books_balance: "200.00", unreconciled: "-120.00", statement_balance: "80.00" }],
          bank_lines: [
            { id: OPEN, bank_account_id: ACCOUNT, booking_date: "2026-11-02", amount: "-120.00", reference: "REF-001",
              counterparty: "Pronat Gashi", status: "waiting_owner", statement_id: STATEMENT, row_no: 2, bank_line_questions: [QUESTION], bank_matches: null },
            { id: DONE, bank_account_id: ACCOUNT, booking_date: "2026-11-03", amount: "350.50", reference: null,
              counterparty: null, status: "reconciled", statement_id: STATEMENT, row_no: 3, bank_line_questions: [],
              bank_matches: { invoice: null, entry: { entry_no: "RK-2026-0004" } } },
          ],
          company_members: members,
          suggest_bank_matches: [{ bank_line_id: OPEN, grp: "decide", kind: "entry", invoice_id: null, entry_id: id(7),
            document_no: "RK-2026-0003", partner_name: null }],
          bank_statements: [{ id: STATEMENT, batch_id: BATCH }],
          import_rows: [{ batch_id: BATCH, row_no: 2, description: "Pagesë fature 14" }, { batch_id: BATCH, row_no: 3, description: " " }],
        };
        return Response.json(rows[pathname.split("/").pop()!] ?? []);
      },
    },
  });
  const context = { db, company: { id: COMPANY } } as unknown as Parameters<typeof getBankMatching>[0];

  it("reads the balances, the suggestions and each line's text from its statement row (F11)", async () => {
    const matching = await getBankMatching(context, "2026-11-01");
    expect(matching).toMatchObject({ statementBalance: BigInt(8000), booksBalance: BigInt(20000), unreconciled: BigInt(-12000),
      accounts: [{ id: ACCOUNT, bankName: "ProCredit", accountId: id(10) }] });
    expect(matching.open).toEqual([expect.objectContaining({
      id: OPEN, description: "Pagesë fature 14", counterparty: "Pronat Gashi", waiting: true, question: QUESTION,
      suggestions: [{ kind: "entry", invoiceId: null, entryId: id(7), documentNo: "RK-2026-0003", partnerName: null, grp: "decide" }],
    })]);
    expect(matching.matched).toEqual([expect.objectContaining({ id: DONE, description: null, matchedWith: "RK-2026-0004", waiting: false, question: null, suggestions: [] })]);
    const lines = calls.find((call) => call.path.endsWith("/bank_lines"))!;
    expect(lines.params.get("company_id")).toBe(`eq.${COMPANY}`);
    expect(lines.params.get("or")).toBe("(status.neq.reconciled,booking_date.gte.2026-11-01)");
    expect(calls.find((call) => call.path.endsWith("/import_rows"))!.params.get("company_id")).toBe(`eq.${COMPANY}`);
  });

  it("offers Pyet klientin only when another owner or admin could answer (#355)", async () => {
    expect(await canAskClient({ ...context, role: "admin" }, id(8))).toBe(false);
    members = [{ user_id: id(9) }];
    expect(await canAskClient({ ...context, role: "accountant" }, id(8))).toBe(true);
    const { params } = calls.findLast((call) => call.path.endsWith("/company_members"))!;
    expect([params.get("company_id"), params.get("role"), params.get("user_id")]).toEqual([`eq.${COMPANY}`, "in.(owner,admin)", `neq.${id(8)}`]);
    expect(await canAskClient({ ...context, role: "owner" }, id(8))).toBe(false);
  });
});
