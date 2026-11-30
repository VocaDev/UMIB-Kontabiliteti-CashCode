import { ledgerCanonicalText } from "../../lib/ledger-hash";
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

/** Reproduce ledger_canonical_text v2 for independent verification of one posted entry. */
export async function getOwnerHashedEntry({ db, company }: CompanyContext, sequence: string) {
  const rows = await readRows<HashLine>((from, to) => db.from("journal_lines")
    .select("line_no,debit::text,credit::text,partner_id,vat_role,accounts!inner(code),vat_codes(code),journal_entries!inner(seq::text,entry_no,entry_date,description,reversal_of,prev_hash)")
    .eq("company_id", company.id).eq("journal_entries.seq", sequence).order("line_no").range(from, to)
    .overrideTypes<HashLine[], { merge: false }>());
  const entry = rows[0]?.journal_entries;
  if (!entry) return null;

  return ledgerCanonicalText({
    companyId: company.id, seq: entry.seq, entryNo: entry.entry_no, entryDate: entry.entry_date,
    description: entry.description, reversalOf: entry.reversal_of, prevHash: entry.prev_hash,
  }, rows.map((row) => ({
    lineNo: row.line_no, accountCode: row.accounts.code, debit: row.debit, credit: row.credit,
    partnerId: row.partner_id, vatCode: row.vat_codes?.code, vatRole: row.vat_role,
  })));
}
