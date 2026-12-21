// Bank matching (#179): the lines of each bank account with what suggest_bank_matches proposes for
// them, and the balances of bank_reconciliation. Built once for a company id, so the own business
// (Banka) and the accountant's open client (#237) read it the same way. Suggestions only: a person
// confirms each one with reconcile_bank_line (matching-actions.ts).
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { toCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import type { CompanyContext } from "../tenancy/queries";

export type Suggestion = {
  /** "bill": the entry of a bill approved from a document, which has no invoice row; linking it posts its payment. */
  kind: "invoice" | "entry" | "bill";
  invoiceId: string | null;
  entryId: string | null;
  documentNo: string;
  partnerName: string | null;
  /** "safe": the amount, the date and the number or NUI agree, and it is the line's only candidate. */
  grp: "safe" | "decide";
};

/** The latest question to the client about a line (#355), and the answer once there is one. */
export type LineQuestion = { question: string; asked_at: string; answer: string | null; answered_at: string | null };

export type MatchLine = {
  id: string;
  bankAccountId: string;
  bookingDate: string;
  amount: bigint;
  reference: string | null;
  counterparty: string | null;
  /** The statement's own text for the line (F11), kept on the import row. */
  description: string | null;
  reconciled: boolean;
  /** What a matched line is linked with: the invoice's number, else the entry's. */
  matchedWith: string | null;
  /** The client hasn't answered yet. The line is still open and can be matched. */
  waiting: boolean;
  question: LineQuestion | null;
  suggestions: Suggestion[];
};

export type BankMatching = {
  /** accountId is the bank's own account in the ledger. */
  accounts: { id: string; bankName: string; accountId: string }[];
  /** The latest statement's closing balance per account, summed; null when no statement was imported. */
  statementBalance: bigint | null;
  booksBalance: bigint;
  /** The lines not yet matched, summed. */
  unreconciled: bigint;
  open: MatchLine[];
  matched: MatchLine[];
};

type ViewRow = { bank_account_id: string; bank_name: string; account_id: string; books_balance: string; unreconciled: string; statement_balance: string | null };
type LineRow = { id: string; bank_account_id: string; booking_date: string; amount: string; reference: string | null;
  counterparty: string | null; status: string; statement_id: string | null; row_no: number | null;
  bank_line_questions: LineQuestion[];
  bank_matches: { invoice: { number: string } | null; entry: { entry_no: string } | null } | null };
type SuggestionRow = { bank_line_id: string; grp: "safe" | "decide"; kind: Suggestion["kind"]; invoice_id: string | null;
  entry_id: string | null; document_no: string; partner_name: string | null };

const ZERO = BigInt(0);

/**
 * The line's one suggestion when it is safe, else null: "Prano të sigurtat" accepts only these. A line the
 * client was asked about isn't safe until the answer comes; "Lidhe" still matches it.
 */
export function safeSuggestion(line: Pick<MatchLine, "reconciled" | "waiting" | "suggestions">): Suggestion | null {
  if (line.reconciled || line.waiting || line.suggestions.length !== 1) return null;
  return line.suggestions[0].grp === "safe" ? line.suggestions[0] : null;
}

/**
 * "Pyet klientin" shows only when someone else in the company could answer: an owner or an admin. In an own
 * business where one person does it all, there is nobody to ask.
 */
export async function canAskClient({ db, company, role }: CompanyContext, userId: string): Promise<boolean> {
  if (role === "owner") return false;
  const { data, error } = await db.from("company_members").select("user_id").eq("company_id", company.id)
    .in("role", ["owner", "admin"]).neq("user_id", userId).limit(1);
  if (error) throw error;
  return data.length > 0;
}

async function suggestionsFor(context: CompanyContext, bankAccountId: string) {
  const { data, error } = await context.db.rpc("suggest_bank_matches", { p_bank_account_id: bankAccountId });
  if (error) throw error;
  return (data ?? []) as SuggestionRow[];
}

/** Each line's text on its statement: bank_lines keeps the reference and the counterparty, the import row the rest. */
async function descriptions(context: CompanyContext, lines: LineRow[]) {
  const { db, company } = context;
  const statementIds = [...new Set(lines.map((line) => line.statement_id).filter((id): id is string => id !== null))];
  const found = new Map<string, string>();
  if (!statementIds.length) return found;
  const statements = await readRows<{ id: string; batch_id: string }>((from, to) => db.from("bank_statements")
    .select("id,batch_id").eq("company_id", company.id).in("id", statementIds).order("id").range(from, to));
  const batchOf = new Map(statements.map((row) => [row.batch_id, row.id]));
  if (!batchOf.size) return found;
  const rows = await readRows<{ batch_id: string; row_no: number; description: string | null }>((from, to) => db.from("import_rows")
    .select("batch_id,row_no,description:fields->>description").eq("company_id", company.id).in("batch_id", [...batchOf.keys()])
    .order("batch_id").order("row_no").range(from, to));
  for (const row of rows) {
    const text = row.description?.trim();
    if (text) found.set(`${batchOf.get(row.batch_id)}:${row.row_no}`, text);
  }
  return found;
}

/** Every open line (whatever its date, as the difference counts them all) and the lines matched from `matchedFrom` on. */
export async function getBankMatching(context: CompanyContext, matchedFrom: string): Promise<BankMatching> {
  const { db, company } = context;
  const [view, rows] = await Promise.all([
    readRows<ViewRow>((from, to) => db.from("bank_reconciliation")
      .select("bank_account_id,bank_name,account_id,books_balance::text,unreconciled::text,statement_balance::text")
      .eq("company_id", company.id).order("bank_name").order("bank_account_id").range(from, to)),
    readRows<LineRow>((from, to) => db.from("bank_lines")
      .select("id,bank_account_id,booking_date,amount::text,reference,counterparty,status,statement_id,row_no,"
        + "bank_line_questions(question,asked_at,answer,answered_at),"
        + "bank_matches(invoice:invoices(number),entry:journal_entries(entry_no))")
      .eq("company_id", company.id).or(`status.neq.reconciled,booking_date.gte.${matchedFrom}`)
      .order("asked_at", { referencedTable: "bank_line_questions", ascending: false })
      .limit(1, { referencedTable: "bank_line_questions" })
      .order("booking_date", { ascending: false }).order("id").range(from, to)
      .overrideTypes<LineRow[], { merge: false }>()),
  ]);
  const withOpen = view.filter((account) => rows.some((row) => row.bank_account_id === account.bank_account_id && row.status !== "reconciled"));
  const [suggested, texts] = await Promise.all([
    Promise.all(withOpen.map((account) => suggestionsFor(context, account.bank_account_id))),
    descriptions(context, rows),
  ]);
  const byLine = new Map<string, Suggestion[]>();
  for (const row of suggested.flat()) {
    const list = byLine.get(row.bank_line_id) ?? [];
    list.push({ kind: row.kind, invoiceId: row.invoice_id, entryId: row.entry_id, documentNo: row.document_no,
      partnerName: row.partner_name, grp: row.grp });
    byLine.set(row.bank_line_id, list);
  }
  const lines: MatchLine[] = rows.map((row) => ({
    id: row.id, bankAccountId: row.bank_account_id, bookingDate: row.booking_date, amount: toCents(row.amount),
    reference: row.reference, counterparty: row.counterparty,
    description: row.statement_id && row.row_no !== null ? texts.get(`${row.statement_id}:${row.row_no}`) ?? null : null,
    reconciled: row.status === "reconciled",
    matchedWith: row.bank_matches?.invoice?.number ?? row.bank_matches?.entry?.entry_no ?? null, waiting: row.status === "waiting_owner", question: row.bank_line_questions[0] ?? null,
    suggestions: row.status === "reconciled" ? [] : byLine.get(row.id) ?? [],
  }));
  const statements = view.filter((account) => account.statement_balance !== null);
  return {
    accounts: view.map((account) => ({ id: account.bank_account_id, bankName: account.bank_name, accountId: account.account_id })),
    statementBalance: statements.length ? statements.reduce((sum, account) => sum + toCents(account.statement_balance!), ZERO) : null,
    booksBalance: view.reduce((sum, account) => sum + toCents(account.books_balance), ZERO),
    unreconciled: view.reduce((sum, account) => sum + toCents(account.unreconciled), ZERO),
    open: lines.filter((line) => !line.reconciled),
    matched: lines.filter((line) => line.reconciled),
  };
}
