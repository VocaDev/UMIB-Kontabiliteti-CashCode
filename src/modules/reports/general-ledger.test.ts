// Libri i madh (#353) against a small stand-in for the Data API that holds the books of two companies and
// answers only what the query asks for. The balances are the sums post_entry keeps in account_balances.
import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fromCents, toCents } from "../../lib/money";
import type { PeriodContext } from "../periods/queries";

const resolveBusinessPeriod = vi.fn();
vi.mock("../periods/queries", () => ({ resolveBusinessPeriod: () => resolveBusinessPeriod() }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));
const { getChart } = await import("../ledger/queries");
const { getAccountCard } = await import("../ledger/account-card");
const { getGeneralLedger, movedAccounts } = await import("./general-ledger");
const { loadLedgerLines } = await import("./ledger-actions");

const september = { id: "sep", year: 2026, month: 9, status: "sealed" } as const;
const october = { id: "oct", year: 2026, month: 10, status: "open" } as const;
const november = { id: "nov", year: 2026, month: 11, status: "open" } as const;
const months = [november, october, september];

type Line = [account: string, debit: string, credit: string, partner?: string];
type Entry = { company: string; date: string; description: string; lines: Line[] };
const sale = (company: string, date: string, total: string, net: string, vat: string, partner: string): Entry => ({
  company, date, description: `Shitje ${partner}`, lines: [["2410", total, "0.00", partner], ["7010", "0.00", net], ["4720", "0.00", vat]],
});
let entries: Entry[];
beforeEach(() => {
  entries = [
    { company: "a", date: "2026-09-01", description: "Hapja", lines: [["2610", "1000.10", "0.00"], ["3100", "0.00", "1000.10"]] },
    sale("a", "2026-09-20", "118.00", "100.00", "18.00", "Klienti Alfa"),
    // Posted before the entry of 5 October, but dated after it: the book goes by date.
    sale("a", "2026-10-20", "0.30", "0.25", "0.05", "Klienti Beta"),
    { company: "a", date: "2026-10-05", description: "Arkëtim", lines: [["2610", "118.00", "0.00"], ["2410", "0.00", "118.00", "Klienti Alfa"]] },
    sale("b", "2026-10-05", "5900.00", "5000.00", "900.00", "Klienti i B-së"),
    // More lines on the bank than one page of the Data API, each of one cent.
    ...Array.from({ length: 1100 }, (): Entry => ({ company: "a", date: "2026-10-31", description: "Provizion",
      lines: [["6800", "0.01", "0.00"], ["2610", "0.00", "0.01"]] })),
    { company: "a", date: "2026-11-02", description: "Qira", lines: [["6500", "300.00", "0.00"], ["2610", "0.00", "300.00"]] },
  ];
});

const codes = ["2410", "2610", "3100", "4720", "6500", "6800", "7010", "9999"];
const periodOf = (date: string) => months.find((m) => date.startsWith(`2026-${String(m.month).padStart(2, "0")}`))!;

function tables(): Record<string, Record<string, unknown>[]> {
  const lines = entries.flatMap((entry, e) => entry.lines.map(([code, debit, credit, partner], l) => ({
    // Ids in another order than the posting order, as real uuids are.
    id: `${e}-${l}`, entry_id: String((e * 7919) % 100_003).padStart(6, "0"), line_no: l + 1, company_id: entry.company,
    account_id: `${entry.company}-${code}`, debit, credit, partner: partner ? { name: partner } : null,
    journal_entries: { id: `entry-${e}`, period_id: periodOf(entry.date).id, seq: String(e + 1), entry_date: entry.date,
      entry_no: `RK-${e + 1}`, description: entry.description },
  })));
  const balances = new Map<string, { company_id: string; account_id: string; period_id: string; debit: bigint; credit: bigint }>();
  for (const line of lines) {
    const key = `${line.account_id} ${line.journal_entries.period_id}`;
    const sum = balances.get(key) ?? { company_id: line.company_id, account_id: line.account_id,
      period_id: line.journal_entries.period_id, debit: BigInt(0), credit: BigInt(0) };
    sum.debit += toCents(line.debit);
    sum.credit += toCents(line.credit);
    balances.set(key, sum);
  }
  return {
    journal_lines: lines.sort((a, b) => a.entry_id.localeCompare(b.entry_id) || a.line_no - b.line_no),
    account_balances: [...balances.values()].map((row) => ({ ...row, debit: fromCents(row.debit), credit: fromCents(row.credit) })),
    accounts: ["a", "b"].flatMap((company_id) => codes.map((code) => ({ id: `${company_id}-${code}`, company_id, code,
      name_sq: `Llogaria ${code}`, name_en: null, type: "asset" }))),
  };
}

const requests: URL[] = [];
function context(period: (typeof months)[number], company = "a") {
  const data = tables();
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch: async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    requests.push(url);
    let rows = data[url.pathname.split("/").at(-1)!];
    for (const [key, value] of url.searchParams) {
      if (!value.startsWith("eq.")) continue;
      rows = rows.filter((row) => key.split(".").reduce<unknown>((at, part) => (at as Record<string, unknown>)[part], row) === value.slice(3));
    }
    const from = Number(url.searchParams.get("offset") ?? 0);
    return Response.json(rows.slice(from, from + Math.min(Number(url.searchParams.get("limit") ?? 1000), 1000)));
  } } });
  return { status: "ready", db, company: { id: company }, role: "owner", period, periods: months } as unknown as PeriodContext;
}

describe("the account card (#180)", () => {
  it.each(months)("reconciles every account including those without movement ($id)", async (month) => {
    const ctx = context(month);
    for (const account of (await getChart(ctx)).balances) {
      const lines = await getAccountCard(ctx, account);
      expect(lines.at(-1)?.running ?? account.opening).toBe(account.closing);
      expect(lines.every((line) => line.account_id === account.id)).toBe(true);
    }
  });
});

describe("the general ledger", () => {
  it.each(months.map((month) => [month.id, month] as const))(
    "ends every account at the trial balance's closing balance, to the cent (%s)", async (_, month) => {
      const trial = (await getChart(context(month))).balances;
      const book = (await getGeneralLedger(context(month)))!;
      expect(book.length).toBeGreaterThan(0);
      for (const { account, lines } of book) {
        const row = trial.find(({ id }) => id === account.id)!;
        expect(lines.at(-1)!.running).toBe(row.closing);
        expect(lines.reduce((sum, line) => sum + line.debit, BigInt(0))).toBe(row.debit);
        expect(lines.reduce((sum, line) => sum + line.credit, BigInt(0))).toBe(row.credit);
      }
      // Nothing with a movement is left out.
      const zero = BigInt(0);
      expect(book.map(({ account }) => account.code)).toEqual(trial.filter((a) => a.debit !== zero || a.credit !== zero).map((a) => a.code));
    });

  it("opens a later month with the balance of every earlier one, and goes by date, then posting order", async () => {
    const book = (await getGeneralLedger(context(october)))!;
    const account = (code: string) => book.find((row) => row.account.code === code)!;
    const customers = account("2410");
    expect(customers.account.opening).toBe(BigInt(11800)); // September's sale
    expect(customers.lines.map((line) => [line.entry_date, line.entry_no, line.partner, line.running])).toEqual([
      ["2026-10-05", "RK-4", "Klienti Alfa", BigInt(0)], ["2026-10-20", "RK-3", "Klienti Beta", BigInt(30)]]);
    const bank = account("2610");
    expect(bank.account.opening).toBe(BigInt(100010));
    expect(bank.lines).toHaveLength(1101); // past the 500 and 1000 rows of one answer
    expect(bank.lines[0].running).toBe(BigInt(111810));
    expect(bank.lines.at(-1)!.running).toBe(BigInt(110710));
    // Capital has only an opening balance this month, so it is in the trial balance and not here.
    expect(book.map((row) => row.account.code)).toEqual(["2410", "2610", "4720", "6800", "7010"]);
    const later = (await getGeneralLedger(context(november)))!;
    expect(later.map(({ account, lines }) => [account.code, account.opening, lines.at(-1)!.running])).toEqual([
      ["2610", BigInt(110710), BigInt(80710)], ["6500", BigInt(0), BigInt(30000)]]);
  });

  it("never shows another company's lines", async () => {
    requests.length = 0;
    const book = (await getGeneralLedger(context(october)))!;
    expect(JSON.stringify(book, (_, value) => (typeof value === "bigint" ? String(value) : value))).not.toContain("B-së");
    expect(book.every(({ account, lines }) => account.id.startsWith("a-") && lines.every((line) => line.account_id === account.id))).toBe(true);
    expect(requests.length).toBeGreaterThan(0);
    for (const url of requests) expect(url.searchParams.get("company_id")).toBe("eq.a");
    const other = (await getGeneralLedger(context(october, "b")))!;
    expect(other.find(({ account }) => account.code === "2410")!.lines.map((line) => line.partner)).toEqual(["Klienti i B-së"]);
  });

  it("gives nothing when an entry was posted between the totals and the lines", async () => {
    const month = context(october);
    entries.push(sale("a", "2026-10-21", "1.18", "1.00", "0.18", "Klienti Alfa"));
    const late = context(october);
    const from = month.db.from.bind(month.db);
    month.db.from = ((table: string) => (table === "journal_lines" ? late.db.from(table) : from(table))) as typeof month.db.from;
    expect(await getGeneralLedger(month)).toBeNull();
  });
});

describe("unfolding an account", () => {
  async function input(code: string, offset = 0) {
    const account = movedAccounts(await getChart(context(october))).find((row) => row.code === code)!;
    return { companyId: "a", period: "2026-10", accountId: account.id, offset, shown: {
      opening: fromCents(account.opening), debit: fromCents(account.debit), credit: fromCents(account.credit), closing: fromCents(account.closing) } };
  }
  beforeEach(() => { resolveBusinessPeriod.mockReset().mockImplementation(async () => context(november)); });

  it("reads 200 lines at a time, and the balance runs on from one part to the next", async () => {
    const first = await loadLedgerLines(await input("2610"));
    if (!first.ok) throw new Error(first.code);
    expect([first.lines.length, first.total, first.lines[0].running, first.lines[199].running]).toEqual([200, 1101, "1118.10", "1116.11"]);
    const next = await loadLedgerLines(await input("2610", 200));
    if (!next.ok) throw new Error(next.code);
    expect(next.lines[0].running).toBe("1116.10");
    const last = await loadLedgerLines(await input("2610", 1000));
    if (!last.ok) throw new Error(last.code);
    expect([last.lines.length, last.lines.at(-1)!.running]).toEqual([101, (await input("2610")).shown.closing]);
  });

  it("gives the line with its entry and partner, the amounts as exact text", async () => {
    const result = await loadLedgerLines(await input("2410"));
    expect(result).toMatchObject({ ok: true, total: 2, lines: [
      { entryId: "entry-3", seq: "4", date: "2026-10-05", entryNo: "RK-4", description: "Arkëtim", partner: "Klienti Alfa",
        debit: "0.00", credit: "118.00", running: "0.00" },
      { entryNo: "RK-3", partner: "Klienti Beta", debit: "0.30", credit: "0.00", running: "0.30" }] });
  });

  it("refuses another company, a foreign account or month, and figures that are no longer the books'", async () => {
    const good = await input("2410");
    const changed = { ok: false, code: "changed" };
    expect(await loadLedgerLines({ ...good, companyId: "b" })).toEqual(changed);
    expect(await loadLedgerLines({ ...good, accountId: "b-2410" })).toEqual(changed);
    expect(await loadLedgerLines({ ...good, period: "2025-10" })).toEqual(changed);
    expect(await loadLedgerLines({ ...good, shown: { ...good.shown, closing: "0.31" } })).toEqual(changed);
    expect(await loadLedgerLines({ ...good, offset: -1 })).toEqual({ ok: false, code: "failed" });
    resolveBusinessPeriod.mockResolvedValue({ status: "signedOut" });
    expect(await loadLedgerLines(good)).toEqual({ ok: false, code: "signedOut" });
  });

  it("hides the details of a database error", async () => {
    const good = await input("2410");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    resolveBusinessPeriod.mockRejectedValue(Object.assign(new Error("denied"), { code: "42501" }));
    expect(await loadLedgerLines(good)).toEqual({ ok: false, code: "failed" });
    expect(error).toHaveBeenCalledWith("Could not read the ledger lines", "42501");
    error.mockRestore();
  });
});
