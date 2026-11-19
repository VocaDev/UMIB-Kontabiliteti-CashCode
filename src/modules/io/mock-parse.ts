// MOCK ONLY, until the import jobs of #123 run (services/ai/kontix_ai/imports has the real parser,
// in Python). A small CSV reader that gives the parser's output shape: import_rows and the
// summary, with the same field names, codes and rules for simple files. io.test.ts checks it
// against the real parser's output on the files in fixtures/. It doesn't read Excel, find a
// header below the first line, or refuse formulas. Delete it with mock-store.ts.
import { createHash } from "node:crypto";
import { fromCents, parseMoneyInput } from "../../lib/money";
import type { ParserImportRow, ParserSummary } from "./parser-shape";
import type { ImportKind } from "./types";

export type MockParseResult =
  | { ok: true; importRows: ParserImportRow[]; summary: ParserSummary }
  | { ok: false; code: "bad_header" | "empty_file" | "no_rows" };

// The parser's header names (bank.py COLUMNS, accounts.py CHART_COLUMNS), normalised.
const COLUMNS: Record<ImportKind, Record<string, string[]>> = {
  bank_statement: {
    booking_date: ["date", "data", "bookingdate", "transactiondate", "postingdate", "dataetransaksionit", "dataeregjistrimit", "datatransaksionit", "datumi"],
    value_date: ["valuedate", "dataevalutes", "datavalutes", "valutadate"],
    description: ["description", "text", "details", "narrative", "purpose", "pershkrimi", "pershkrim", "qellimiipageses", "arsyeja"],
    counterparty: ["counterparty", "beneficiary", "payee", "payer", "name", "emri", "perfituesi", "emriperfituesit", "paguesi", "partner", "emriipartnerit"],
    reference: ["reference", "ref", "referenca", "referencenumber", "transactionid", "bankreference"],
    amount: ["amount", "shuma", "vlera", "iznosi"],
    balance: ["balance", "balanceafter", "runningbalance", "bilanci", "gjendja", "saldo"],
    currency: ["currency", "ccy", "monedha", "mon"],
  },
  chart_of_accounts: {
    code: ["code", "kodi", "accountcode", "kodiillogarise", "llogaria", "account"],
    name_sq: ["namesq", "emrisq", "emertimisq", "pershkrimisq"],
    name_en: ["nameen", "emrien", "emertimien", "pershkrimien"],
    name: ["name", "accountname", "emri", "emertimi", "pershkrimi"],
    type: ["type", "lloji", "tipi", "kategoria", "class"],
    parent: ["parent", "parentcode", "parentaccount", "prindi", "kodiiprindit", "llogariaprind"],
  },
};
const TYPES: Record<string, string> = Object.fromEntries(
  Object.entries({
    asset: ["asset", "assets", "aktiv", "aktivet", "aktive"],
    liability: ["liability", "liabilities", "detyrim", "detyrime", "detyrimet", "pasiv", "pasivet"],
    equity: ["equity", "kapital", "kapitali"],
    revenue: ["revenue", "revenues", "income", "eardhura", "teardhura", "teardhurat", "ardhura"],
    expense: ["expense", "expenses", "shpenzim", "shpenzime", "shpenzimet", "kosto"],
  }).flatMap(([kind, names]) => names.map((n) => [n, kind])),
);
const CODE = /^\d+(?:\.\d+)*$/;

/** As the parser's normalise: lower case, no accents, letters and digits only. */
const normalise = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

function isoDate(text: string): string | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text) ?? /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(text);
  if (!m) return null;
  const [y, mo, d] = m[1].length === 4 ? [+m[1], +m[2], +m[3]] : [+m[3], +m[2], +m[1]];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (y < 1990 || y > 2100 || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

function cents(text: string): bigint | null {
  const parsed = parseMoneyInput(text, { allowNegative: true });
  return parsed.kind === "invalid" ? null : parsed.cents;
}
const money = fromCents;

class BadRow {
  constructor(readonly code: string, readonly field: string) {}
}

export function mockParse(kind: ImportKind, text: string): MockParseResult {
  if (!text.trim()) return { ok: false, code: "empty_file" };
  const fileSha = sha256(text);
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).map((l, i) => ({ no: i + 1, l })).filter((x) => x.l.trim() !== "");
  const sep = lines[0].l.includes(";") ? ";" : ",";
  const header = lines[0].l.split(sep).map(normalise);
  const mapping: Record<string, number> = {};
  for (const [field, names] of Object.entries(COLUMNS[kind])) {
    const at = header.findIndex((h) => names.includes(h));
    if (at >= 0) mapping[field] = at;
  }
  const has = (f: string) => f in mapping;
  if (kind === "bank_statement" ? !has("booking_date") || !has("amount") : !has("code") || !has("type") || !(has("name") || has("name_sq") || has("name_en"))) {
    return { ok: false, code: "bad_header" };
  }

  const out: ParserImportRow[] = [];
  const good: { rowNo: number; fields: Record<string, string | null>; amount: bigint; balance: bigint | null }[] = [];
  const seen = new Set<string>();
  for (const { no, l } of lines.slice(1)) {
    const cells = l.split(sep);
    const get = (f: string) => (has(f) ? (cells[mapping[f]] ?? "").trim() : "");
    const raw = Object.fromEntries(Object.keys(mapping).map((f) => [f, get(f)]));
    try {
      if (kind === "bank_statement") good.push({ rowNo: no, ...bankRow(get) });
      else {
        const fields = chartRow(get);
        if (seen.has(fields.code!)) throw new BadRow("duplicate_row", "code");
        seen.add(fields.code!);
        out.push({ row_no: no, fields, error_code: null });
      }
    } catch (e) {
      if (!(e instanceof BadRow)) throw e;
      out.push({ row_no: no, fields: { raw, message: e.code, field: e.field }, error_code: e.code });
    }
  }

  let summary: ParserSummary = {};
  if (kind === "bank_statement") {
    const order = checkBalances(good, out);
    for (const g of good) out.push({ row_no: g.rowNo, fields: { ...g.fields, line_hash: sha256(`${fileSha}|${g.rowNo}|${g.fields.reference ?? ""}`) }, error_code: null });
    const currencies = new Set(good.map((g) => g.fields.currency!));
    if (currencies.size > 1) out.push({ row_no: 0, fields: { raw: {}, message: "mixed_currency", field: null }, error_code: "mixed_currency" });
    if (!out.length) return { ok: false, code: "no_rows" };
    let opening: string | null = null;
    let closing: string | null = null;
    if (good.length && good.every((g) => g.balance !== null)) {
      const [first, last] = order === "oldest_first" ? [good[0], good[good.length - 1]] : [good[good.length - 1], good[0]];
      opening = money(first.balance! - first.amount);
      closing = money(last.balance!);
    }
    const dates = good.map((g) => g.fields.booking_date!).sort();
    summary = {
      opening_balance: opening,
      closing_balance: closing,
      currency: currencies.size <= 1 ? ([...currencies][0] ?? "EUR") : null,
      iban: null,
      from_date: dates[0] ?? null,
      to_date: dates[dates.length - 1] ?? null,
      line_count: good.length,
      order,
    };
  } else if (!out.length) return { ok: false, code: "no_rows" };

  return { ok: true, importRows: out.sort((a, b) => a.row_no - b.row_no), summary };
}

function bankRow(get: (f: string) => string) {
  const booking = isoDate(get("booking_date"));
  if (!booking) throw new BadRow("bad_date", "booking_date");
  const valueDate = get("value_date") ? isoDate(get("value_date")) : null;
  if (get("value_date") && !valueDate) throw new BadRow("bad_date", "value_date");
  if (!get("amount")) throw new BadRow("missing_amount", "amount");
  const amount = cents(get("amount"));
  if (amount === null) throw new BadRow("bad_amount", "amount");
  if (amount === BigInt(0)) throw new BadRow("zero_amount", "amount");
  const balance = get("balance") ? cents(get("balance")) : null;
  if (get("balance") && balance === null) throw new BadRow("bad_balance", "balance");
  const currency = (get("currency") || "EUR").toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new BadRow("bad_currency", "currency");
  return {
    amount,
    balance,
    fields: {
      booking_date: booking,
      value_date: valueDate,
      amount: money(amount),
      currency,
      counterparty: get("counterparty") || null,
      reference: get("reference") || null,
      description: get("description") || null,
      balance: balance === null ? null : money(balance),
    },
  };
}

function chartRow(get: (f: string) => string): Record<string, string | null> {
  const code = get("code");
  if (!code) throw new BadRow("missing_code", "code");
  if (!CODE.test(code) || code.length > 12) throw new BadRow("bad_account_code", "code");
  const nameSq = get("name_sq") || get("name") || get("name_en");
  const nameEn = get("name_en") || get("name") || get("name_sq");
  if (!nameSq) throw new BadRow("missing_name", "name");
  if (Math.max(nameSq.length, nameEn.length) > 200) throw new BadRow("name_too_long", "name");
  const type = TYPES[normalise(get("type"))];
  if (!type) throw new BadRow("bad_type", "type");
  const parent = get("parent") || null;
  if (parent !== null && (!CODE.test(parent) || parent.length > 12 || parent === code)) throw new BadRow("bad_parent", "parent");
  return { code, name_sq: nameSq, name_en: nameEn, type, parent };
}

/** As the parser's _check_balances: the running balance must add up, oldest or newest first. */
function checkBalances(good: { rowNo: number; fields: Record<string, string | null>; amount: bigint; balance: bigint | null }[], out: ParserImportRow[]) {
  if (good.length < 2 || good.some((g) => g.balance === null)) return "oldest_first" as const;
  const forward = good.slice(1).map((g, i) => g.balance === good[i].balance! + g.amount);
  if (forward.every(Boolean)) return "oldest_first" as const;
  if (good.slice(1).every((g, i) => g.balance! + good[i].amount === good[i].balance)) return "newest_first" as const;
  for (let i = good.length - 1; i > 0; i--) {
    if (forward[i - 1]) continue;
    const [bad] = good.splice(i, 1);
    const raw = Object.fromEntries(Object.entries(bad.fields).map(([k, v]) => [k, v ?? ""]));
    out.push({ row_no: bad.rowNo, fields: { raw, message: "balance_mismatch", field: "balance" }, error_code: "balance_mismatch" });
  }
  return "oldest_first" as const;
}
