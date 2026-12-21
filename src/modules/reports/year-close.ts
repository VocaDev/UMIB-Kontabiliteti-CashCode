// What stands between the open year and "Mbylle vitin" (#238), from year_close_check (#229), the same
// function close_year asks. The screen never decides by itself that a year is ready.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import type { PeriodContext } from "../periods/queries";
import { getClosedYear, getStatement, type ClosedYear } from "./statements";

/** A row of the list. "waiting": it is looked at once the months before it are sealed. */
export type YearItem = {
  kind: "ended" | "earlierYear" | "months" | "december" | "decemberSealed" | "vat" | "depreciation" | "payroll" | "account" | "other";
  state: "done" | "missing" | "waiting";
  /** The first month where it is missing. */
  month?: number;
  /** The earlier year to close first. */
  year?: number;
};
export type YearClose = {
  year: number;
  closed: ClosedYear | null;
  ready: boolean;
  items: YearItem[];
  /** Gaps in months that are sealed already. They take no entry any more, so they don't stop the close. */
  warnings: { kind: "vat" | "depreciation" | "payroll"; months: number[] }[];
  /** What the closing entry moves to 3400, and whether there is anything to move. */
  result: bigint;
  hasActivity: boolean;
};

type Gap = { kind: string; month?: number; year?: number };
const MONTHLY = ["vat", "depreciation", "payroll"] as const;
const KNOWN = ["closed", "year_not_ended", "earlier_year", "month_missing", "month_open", "december_sealed", "december_not_ready",
  "no_retained_earnings", ...MONTHLY];

function gaps(value: unknown): Gap[] {
  if (!Array.isArray(value) || value.some((gap) => typeof gap?.kind !== "string")) throw new Error("Missing year checklist");
  return value as Gap[];
}

/** The list of the screen from the blockers of year_close_check. */
export function yearItems(blockers: Gap[]): YearItem[] {
  const first = (...kinds: string[]) => {
    const months = blockers.filter((gap) => kinds.includes(gap.kind)).map((gap) => gap.month ?? 0);
    return months.length ? Math.min(...months) : undefined;
  };
  const row = (kind: YearItem["kind"], month: number | undefined): YearItem =>
    month === undefined ? { kind, state: "done" } : { kind, state: "missing", ...(month > 0 && { month }) };
  const has = (kind: string) => blockers.some((gap) => gap.kind === kind);
  const earlier = blockers.filter((gap) => gap.kind === "earlier_year").map((gap) => gap.year ?? 0);
  const months = row("months", first("month_missing", "month_open"));
  const december: YearItem = has("december_sealed") ? { kind: "decemberSealed", state: "missing", month: 12 }
    : months.state === "missing" ? { kind: "december", state: "waiting" }
      : row("december", first("december_not_ready"));
  return [
    { kind: "ended", state: has("year_not_ended") ? "missing" : "done" },
    // These two are named only when they are in the way: most companies never meet them.
    ...(earlier.length ? [{ kind: "earlierYear" as const, state: "missing" as const, year: Math.min(...earlier) }] : []),
    months, december,
    ...MONTHLY.map((kind) => row(kind, first(kind))),
    ...(has("no_retained_earnings") ? [{ kind: "account" as const, state: "missing" as const }] : []),
    // A blocker this screen doesn't know yet still shows, so the list is never all green beside a closed button.
    ...(blockers.some((gap) => !KNOWN.includes(gap.kind)) ? [{ kind: "other" as const, state: "missing" as const }] : []),
  ];
}

export async function getYearClose(context: Pick<PeriodContext, "db" | "company">, year: number): Promise<YearClose> {
  const { db, company } = context;
  const [check, closed, income] = await Promise.all([
    db.rpc("year_close_check", { p_company_id: company.id, p_year: year }),
    getClosedYear(context, year), getStatement(context, year, "income"),
  ]);
  if (check.error) throw check.error;
  if (income.kind !== "income") throw new Error("Missing year checklist");
  const late = gaps(check.data?.warnings);
  return {
    year, closed, ready: check.data.ready === true, items: yearItems(gaps(check.data?.blockers)),
    warnings: MONTHLY.map((kind) => ({ kind, months: late.filter((gap) => gap.kind === kind).map((gap) => gap.month ?? 0).sort((a, b) => a - b) }))
      .filter(({ months }) => months.length > 0),
    result: income.result.amount,
    hasActivity: [...income.revenue.lines, ...income.expenses.lines].some((line) => line.amount !== BigInt(0)),
  };
}
