// The five annual statements of Law 06/L-032 (#238), from the functions of #229: every row has this year's
// amount and last year's. The totals are added here, exactly, in cents. The annual pack prints the same
// rows (services/ai/kontix_ai/exports.py), and the fixture annual-pack.json checks both sides.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { sumCents, toCents } from "../../lib/money";
import type { PeriodContext } from "../periods/queries";

export const STATEMENTS = ["balance", "income", "cash", "equity", "notes"] as const;
export type StatementKind = (typeof STATEMENTS)[number];

export type Pair = { amount: bigint; prior: bigint };
export type StatementLine = Pair & { code: string; nameSq: string; nameEn: string };
export type StatementGroup = Pair & { lines: StatementLine[] };
export const NOTE_POLICIES = ["basis", "currency", "revenue", "fixed_assets", "inventory", "receivables", "vat"] as const;
export type NotePolicy = (typeof NOTE_POLICIES)[number];
export const NOTE_TABLES = ["fixed_assets", "receivables", "payables"] as const;
export type NoteAmounts = { prior: bigint; opening: bigint; movement: bigint; closing: bigint };
export type NoteTable = { section: (typeof NOTE_TABLES)[number]; total: NoteAmounts; lines: (NoteAmounts & Omit<StatementLine, keyof Pair>)[] };

export type Statement =
  | { kind: "balance"; assets: StatementGroup; liabilities: StatementGroup; equity: StatementGroup; result: Pair; totalEquity: Pair; total: Pair }
  | { kind: "income"; revenue: StatementGroup; expenses: StatementGroup; result: Pair }
  | { kind: "cash"; opening: Pair; operating: StatementGroup; investing: StatementGroup; financing: StatementGroup; closing: Pair }
  | { kind: "equity"; opening: Pair; result: Pair; newCapital: Pair; withdrawals: Pair; closing: Pair }
  | { kind: "notes"; policies: NotePolicy[]; tables: NoteTable[] };

type Raw = Record<string, unknown>;
const invalid = () => new Error("Invalid annual statement response");

/** The rows of a function, as objects. Anything else is an error, never an empty statement. */
function asRows(value: unknown): Raw[] {
  if (!Array.isArray(value) || value.some((row) => typeof row !== "object" || row === null)) throw invalid();
  return value as Raw[];
}
/** An amount as the database wrote it, a decimal string. A number could already be rounded, so it is refused. */
function cents(value: unknown): bigint {
  if (typeof value !== "string") throw invalid();
  return toCents(value);
}
function account(row: Raw) {
  const { code, name_sq, name_en } = row;
  if (typeof code !== "string" || typeof name_sq !== "string") throw invalid();
  return { code, nameSq: name_sq, nameEn: typeof name_en === "string" ? name_en : name_sq };
}
const pair = (row: Raw): Pair => ({ amount: cents(row.amount), prior: cents(row.prior_amount) });
const add = (a: Pair, b: Pair): Pair => ({ amount: a.amount + b.amount, prior: a.prior + b.prior });

function group(rows: Raw[], kind: string): StatementGroup {
  const lines = rows.filter((row) => row.kind === kind).map((row) => ({ ...account(row), ...pair(row) }));
  return { lines, amount: sumCents(lines.map((line) => line.amount)), prior: sumCents(lines.map((line) => line.prior)) };
}
function only(rows: Raw[], kind: string, field = "kind"): Pair {
  const row = rows.find((candidate) => candidate[field] === kind);
  if (!row) throw invalid();
  return pair(row);
}

function toNotes(rows: Raw[]): Extract<Statement, { kind: "notes" }> {
  const policies = rows.filter((row) => row.section === "policy").map((row) => {
    const policy = NOTE_POLICIES.find((name) => row.key === `notes.policy.${name}`);
    if (!policy) throw invalid();
    return policy;
  });
  const fields = ["prior", "opening", "movement", "closing"] as const;
  const tables = NOTE_TABLES.map((section) => {
    const lines = rows.filter((row) => row.section === section).map((row) => ({ ...account(row),
      prior: cents(row.prior_closing), opening: cents(row.opening), movement: cents(row.movement), closing: cents(row.closing) }));
    const total = Object.fromEntries(fields.map((field) => [field, sumCents(lines.map((line) => line[field]))])) as NoteAmounts;
    return { section, lines, total };
  });
  return { kind: "notes", policies, tables };
}

/** One statement from the rows of its function. */
export function toStatement(kind: StatementKind, value: unknown): Statement {
  const rows = asRows(value);
  if (kind === "balance") {
    const liabilities = group(rows, "liability");
    const equity = group(rows, "equity");
    const result = only(rows, "result");
    const totalEquity = add(equity, result);
    return { kind, assets: group(rows, "asset"), liabilities, equity, result, totalEquity, total: add(liabilities, totalEquity) };
  }
  if (kind === "income") return { kind, revenue: group(rows, "revenue"), expenses: group(rows, "expense"), result: only(rows, "result") };
  if (kind === "cash") {
    return { kind, opening: only(rows, "opening"), operating: group(rows, "operating"), investing: group(rows, "investing"),
      financing: group(rows, "financing"), closing: only(rows, "closing") };
  }
  if (kind === "equity") {
    const line = (name: string) => only(rows, name, "line");
    return { kind, opening: line("opening"), result: line("result"), newCapital: line("new_capital"),
      withdrawals: line("withdrawals"), closing: line("closing") };
  }
  return toNotes(rows);
}

// The amounts are asked as text: PostgREST writes a numeric as a JSON number, which the browser's parser rounds.
const AMOUNTS = "amount::text,prior_amount::text";
const SOURCES: Record<StatementKind, { fn: string; columns: string }> = {
  balance: { fn: "year_balance_sheet", columns: `kind,code,name_sq,name_en,${AMOUNTS}` },
  income: { fn: "year_income_statement", columns: `kind,code,name_sq,name_en,${AMOUNTS}` },
  cash: { fn: "year_cash_flow", columns: `kind,code,name_sq,name_en,${AMOUNTS}` },
  equity: { fn: "year_equity_changes", columns: `line,${AMOUNTS}` },
  notes: { fn: "year_notes", columns: "section,key,code,name_sq,name_en,opening::text,movement::text,closing::text,prior_closing::text" },
};

type YearContext = Pick<PeriodContext, "db" | "company">;

/** One of the five statements of a year. The database refuses anyone who isn't a member of the company. */
export async function getStatement({ db, company }: YearContext, year: number, kind: StatementKind): Promise<Statement> {
  const { fn, columns } = SOURCES[kind];
  const { data, error } = await db.rpc(fn, { p_company_id: company.id, p_year: year }).select(columns);
  if (error) throw error;
  return toStatement(kind, data);
}

export type ClosedYear = { closedAt: string; result: bigint; entryId: string | null };

/** When and how a year was closed, or null while it is open. */
export async function getClosedYear({ db, company }: YearContext, year: number): Promise<ClosedYear | null> {
  const { data, error } = await db.from("fiscal_years").select("closed_at,result::text,closing_entry_id")
    .eq("company_id", company.id).eq("year", year).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as unknown as { closed_at: string; result: string; closing_entry_id: string | null };
  return { closedAt: row.closed_at, result: toCents(row.result), entryId: row.closing_entry_id };
}
