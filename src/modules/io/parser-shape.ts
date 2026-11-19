// The parser's output (services/ai/kontix_ai/imports, #138) as the import job stores it:
// ParseResult.to_import_rows() gives the import_rows of #122, and ParseResult.summary the
// batch's summary. fromParserOutput turns both into what the preview shows. The real store and
// the mock store both go through it, so the screen reads one shape.
import type { BankSummary, ImportError, ImportRow } from "./types";

/** One import_rows row: a good row (error_code null) or a bad one (fields.raw are its cells). */
export type ParserImportRow =
  | { row_no: number; fields: Record<string, string | null>; error_code: null }
  | { row_no: number; fields: { raw: Record<string, string>; message: string; field: string | null }; error_code: string };

/** ParseResult.summary for a bank statement; {} for the other kinds. */
export type ParserSummary = {
  opening_balance?: string | null;
  closing_balance?: string | null;
  currency?: string | null;
  iban?: string | null;
  from_date?: string | null;
  to_date?: string | null;
  line_count?: number;
  order?: "oldest_first" | "newest_first";
};

export function fromParserOutput(
  importRows: ParserImportRow[],
  summary: ParserSummary,
): { rows: ImportRow[]; errors: ImportError[]; summary: BankSummary | null } {
  const rows: ImportRow[] = [];
  const errors: ImportError[] = [];
  for (const r of importRows) {
    if (r.error_code === null) rows.push({ rowNo: r.row_no, fields: r.fields });
    else errors.push({ rowNo: r.row_no, code: r.error_code, field: r.fields.field, raw: r.fields.raw ?? null });
  }
  return {
    rows,
    errors,
    summary:
      summary.line_count === undefined
        ? null
        : {
            openingBalance: summary.opening_balance ?? null,
            closingBalance: summary.closing_balance ?? null,
            currency: summary.currency ?? null,
            iban: summary.iban ?? null,
            fromDate: summary.from_date ?? null,
            toDate: summary.to_date ?? null,
            lineCount: summary.line_count,
            order: summary.order ?? "oldest_first",
          },
  };
}

/** What the errors list shows of a bad row: the bad cell, or all the row's cells when there is none. */
export function rawText(error: ImportError): string | null {
  if (!error.raw) return null;
  if (error.field && error.raw[error.field]) return error.raw[error.field];
  const cells = Object.values(error.raw).filter((v) => v !== "");
  return cells.length ? cells.join(" · ") : null;
}
