// Reads data/seed/ (#72, #75). Server only: it uses the file system, so a client
// component that imports it fails the build. Nothing outside src/lib/demo reads the seed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { toCents } from "../money";
import { addDemoOnly } from "./demo-only";
import type { Account, AccountType, BankLine, Company, Invoice, InvoiceKind, JournalEntry, Partner, PartnerKind } from "./types";

type Row = Record<string, string>;

/** CSV with a header row, quoted fields ("Banka, ProCredit") and LF or CRLF line ends. */
export function parseCsv(text: string): Row[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted && ch === '"' && text[i + 1] === '"') {
      field += '"'; // "" inside quotes is one quote
      i++;
    } else if (ch === '"') {
      quoted = !quoted;
    } else if (quoted) {
      field += ch;
    } else if (ch === ",") {
      endField();
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else {
      field += ch;
    }
  }
  if (field || row.length) endRow(); // the last line may have no line end
  const [header, ...body] = rows.filter((r) => r.some((cell) => cell !== ""));
  return body.map((r, n) => {
    if (r.length !== header.length) throw new Error(`CSV row ${n + 2} has ${r.length} fields, expected ${header.length}`);
    return Object.fromEntries(header.map((name, j) => [name, r[j]]));
  });
}

function read(file: string): Row[] {
  return parseCsv(readFileSync(join(process.cwd(), "data", "seed", file), "utf8"));
}

function oneOf<T extends string>(value: string, allowed: readonly T[]): T {
  if (!allowed.includes(value as T)) throw new Error(`Unexpected seed value "${value}"`);
  return value as T;
}

function isoDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`Seed date is not ISO: "${value}"`);
  return value;
}

const ACCOUNT_TYPES: readonly AccountType[] = ["asset", "liability", "equity", "revenue", "expense"];
const PARTNER_KINDS: readonly PartnerKind[] = ["customer", "supplier"];
const INVOICE_KINDS: readonly InvoiceKind[] = ["sales", "purchase"];

export type Seed = {
  companies: Company[];
  accounts: Account[];
  entries: JournalEntry[];
  partners: Partner[];
  invoices: Omit<Invoice, "partnerName" | "amountPaid" | "amountOpen">[];
  bankLines: BankLine[];
};

function loadSeed(): Seed {
  const entries = new Map<string, JournalEntry>();
  for (const r of read("journal_entries.csv")) {
    // The seed has one row per line and no entry number or description,
    // so the id is the number and the first line's text is the description.
    const entry = entries.get(r.entry_id) ?? {
      id: r.entry_id,
      companyId: r.company_id,
      entryNo: r.entry_id,
      entryDate: isoDate(r.date),
      description: r.description,
      lines: [],
    };
    entry.lines.push({
      lineNo: entry.lines.length + 1,
      accountCode: r.account_code,
      description: r.description,
      debit: toCents(r.debit),
      credit: toCents(r.credit),
    });
    entries.set(r.entry_id, entry);
  }

  return {
    companies: read("companies.csv").map((r) => ({ id: r.company_id, name: r.company_name, nui: r.fiscal_number })),
    accounts: read("chart-of-accounts.csv").map((r) => ({
      code: r.code,
      nameSq: r.name_sq,
      nameEn: r.name_en,
      type: oneOf(r.type, ACCOUNT_TYPES),
    })),
    entries: [...entries.values()],
    partners: read("partners.csv").map((r) => ({
      id: r.partner_id,
      companyId: r.company_id,
      name: r.name,
      kind: oneOf(r.type, PARTNER_KINDS),
      nui: null, // not in the seed; demo-only.ts adds them
    })),
    invoices: read("invoices.csv").map((r) => ({
      id: r.invoice_id,
      companyId: r.company_id,
      kind: oneOf(r.type, INVOICE_KINDS),
      number: r.invoice_id,
      partnerId: r.partner_id,
      issueDate: isoDate(r.date),
      dueDate: null, // not in the seed; demo-only.ts adds them
      accountCode: r.account_code,
      netTotal: toCents(r.subtotal),
      vatTotal: toCents(r.vat_amount),
      grossTotal: toCents(r.total_amount),
    })),
    bankLines: read("bank_lines.csv").map((r) => ({
      id: r.bank_line_id,
      companyId: r.company_id,
      bookingDate: isoDate(r.date),
      description: r.description,
      amount: toCents(r.amount),
      matchedInvoiceId: r.matched_invoice_id || null,
      matchedEntryId: r.matched_entry_id || null,
    })),
  };
}

let cache: Seed | null = null;

/** The seed plus the demo-only rows, read once per server process. */
export function seed(): Seed {
  return (cache ??= addDemoOnly(loadSeed()));
}
