// MOCK ONLY, until the import jobs of #123 run (PR #138 has the real parser, in Python).
// A small CSV reader with the same output shape and error codes, so the preview can be built
// and tried. It understands only simple files. Delete it with mock-store.ts.
import { parseDateInput } from "../../components/ui/postingDate";
import { fromCents, parseMoneyInput, toCents } from "../../lib/money";
import type { BankSummary, ImportError, ImportKind, ImportRow } from "./types";

export type MockParseResult =
  | { ok: true; rows: ImportRow[]; errors: ImportError[]; summary: BankSummary | null }
  | { ok: false; code: "bad_header" | "empty_file" | "no_rows" };

const HEADERS: Record<ImportKind, Record<string, string[]>> = {
  bank_statement: {
    date: ["date", "data", "booking_date"],
    description: ["description", "pershkrimi", "përshkrimi"],
    amount: ["amount", "shuma"],
    balance: ["balance", "gjendja"],
  },
  chart_of_accounts: {
    code: ["code", "kodi"],
    name_sq: ["name_sq", "emri"],
    name_en: ["name_en"],
    type: ["type", "lloji"],
  },
};
const REQUIRED: Record<ImportKind, string[]> = { bank_statement: ["date", "description", "amount"], chart_of_accounts: ["code", "name_sq", "type"] };
const TYPES: Record<string, string> = {
  asset: "asset", aktiv: "asset", liability: "liability", detyrim: "liability", equity: "equity", kapital: "equity",
  revenue: "revenue", "te_ardhura": "revenue", expense: "expense", shpenzim: "expense",
};

function amount(raw: string): string | null {
  const parsed = parseMoneyInput(raw, { allowNegative: true });
  return parsed.kind === "invalid" ? null : fromCents(parsed.cents);
}

export function mockParse(kind: ImportKind, text: string): MockParseResult {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).map((l, i) => ({ no: i + 1, l })).filter((x) => x.l.trim() !== "");
  if (!lines.length) return { ok: false, code: "empty_file" };
  const sep = lines[0].l.includes(";") ? ";" : ",";
  const header = lines[0].l.split(sep).map((h) => h.trim().toLowerCase());
  const col: Record<string, number> = {};
  for (const [field, names] of Object.entries(HEADERS[kind])) col[field] = header.findIndex((h) => names.includes(h));
  if (REQUIRED[kind].some((f) => col[f] < 0)) return { ok: false, code: "bad_header" };

  const rows: ImportRow[] = [];
  const errors: ImportError[] = [];
  const seen = new Set<string>();
  for (const { no, l } of lines.slice(1)) {
    const cells = l.split(sep).map((c) => c.trim());
    const get = (f: string) => (col[f] >= 0 ? (cells[col[f]] ?? "") : "");
    const fail = (code: string, field: string) => errors.push({ rowNo: no, code, field, raw: get(field) || null });
    if (kind === "bank_statement") {
      const date = parseDateInput(get("date"));
      const value = amount(get("amount"));
      const balance = get("balance") ? amount(get("balance")) : null;
      if (!date) fail("bad_date", "date");
      else if (value === null) fail("bad_amount", "amount");
      else if (value === "0.00") fail("zero_amount", "amount");
      else rows.push({ rowNo: no, fields: { booking_date: date, description: get("description"), amount: value, balance } });
    } else {
      const code = get("code");
      const type = TYPES[get("type").toLowerCase()];
      if (!code) fail("missing_code", "code");
      else if (!/^\d{3,6}$/.test(code)) fail("bad_account_code", "code");
      else if (seen.has(code)) fail("duplicate_row", "code");
      else if (!get("name_sq")) fail("missing_name", "name_sq");
      else if (!type) fail("bad_type", "type");
      else {
        seen.add(code);
        rows.push({ rowNo: no, fields: { code, name_sq: get("name_sq"), name_en: get("name_en") || null, type } });
      }
    }
  }

  if (!rows.length && !errors.length) return { ok: false, code: "no_rows" };

  let summary: BankSummary | null = null;
  if (kind === "bank_statement") {
    const dates = rows.map((r) => r.fields.booking_date!).sort();
    const first = rows[0];
    const last = rows[rows.length - 1];
    // The balance before the first line: its balance minus its amount.
    const opening = first?.fields.balance != null ? fromCents(toCents(first.fields.balance) - toCents(first.fields.amount!)) : null;
    summary = {
      openingBalance: opening,
      closingBalance: last?.fields.balance ?? null,
      fromDate: dates[0] ?? null,
      toDate: dates[dates.length - 1] ?? null,
      lineCount: rows.length,
    };
  }
  return { ok: true, rows, errors, summary };
}

