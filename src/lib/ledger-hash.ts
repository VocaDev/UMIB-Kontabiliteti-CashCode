type HashEntry = {
  companyId: string;
  seq: string | number;
  entryNo: string;
  entryDate: string;
  description: string;
  reversalOf?: string | null;
  prevHash: string;
};

type HashLine = {
  lineNo: number;
  accountCode: string;
  debit: string;
  credit: string;
  partnerId?: string | null;
  vatCode?: string | null;
  vatRole?: string | null;
};

const escapeText = (text: string) => text.replaceAll("\\", "\\\\").replaceAll("|", "\\|").replaceAll("\n", "\\n");

/** Reproduce ledger_canonical_text v2 from lines in line number order. */
export function ledgerCanonicalText(entry: HashEntry, lines: HashLine[]): string {
  const head = ["v2", entry.companyId, entry.seq, escapeText(entry.entryNo), entry.entryDate,
    escapeText(entry.description), entry.reversalOf ?? "-", entry.prevHash].join("|");
  const rows = lines.map((line) => ["L", line.lineNo, escapeText(line.accountCode), line.debit, line.credit,
    line.partnerId ?? "-", line.vatCode == null ? "-" : escapeText(line.vatCode), line.vatRole ?? "-"].join("|"));
  return [head, ...rows].join("\n");
}
