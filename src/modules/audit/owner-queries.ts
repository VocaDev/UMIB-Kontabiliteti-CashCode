import { readRows } from "../../lib/supabase/read";
import type { CompanyContext } from "../tenancy/queries";

type HashLine = {
  line_no: number; debit: string; credit: string; partner_id: string | null; vat_role: string | null;
  accounts: { code: string }; vat_codes: { code: string } | null;
  journal_entries: {
    seq: string; entry_no: string; entry_date: string; description: string;
    reversal_of: string | null; prev_hash: string;
  };
};

const escape = (text: string) => text.replaceAll("\\", "\\\\").replaceAll("|", "\\|").replaceAll("\n", "\\n");

/** Reproduce ledger_canonical_text v2 for independent verification of one posted entry. */
export async function getOwnerHashedEntry({ db, company }: CompanyContext, sequence: string) {
  const rows = await readRows<HashLine>((from, to) => db.from("journal_lines")
    .select("line_no,debit::text,credit::text,partner_id,vat_role,accounts!inner(code),vat_codes(code),journal_entries!inner(seq::text,entry_no,entry_date,description,reversal_of,prev_hash)")
    .eq("company_id", company.id).eq("journal_entries.seq", sequence).order("line_no").range(from, to)
    .overrideTypes<HashLine[], { merge: false }>());
  const entry = rows[0]?.journal_entries;
  if (!entry) return null;

  const head = ["v2", company.id, entry.seq, escape(entry.entry_no), entry.entry_date, escape(entry.description),
    entry.reversal_of ?? "-", entry.prev_hash].join("|");
  const lines = rows.map((row) => ["L", row.line_no, escape(row.accounts.code), row.debit, row.credit,
    row.partner_id ?? "-", row.vat_codes ? escape(row.vat_codes.code) : "-", row.vat_role ?? "-"].join("|"));
  return [head, ...lines].join("\n");
}
