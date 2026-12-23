// The shapes of the io module (imports). They follow #122 (import_batches, import_rows,
// confirm_import) and the parser output of #138 (rows, errors, summary).

/** What is imported. Opening balances also come with /opening-balances (#121); the file import is #232. */
export type ImportKind = "bank_statement" | "chart_of_accounts" | "opening_balances";

/**
 * The batch's life: the file is uploading, the job reads it, then a person looks at the preview
 * and confirms or cancels. "failed" means the whole file was refused.
 */
export type BatchStatus = "uploading" | "reading" | "ready" | "failed" | "confirmed" | "cancelled";

/** One row as the parser read it. Money is a decimal string, dates are ISO (as in #138). */
export type ImportRow = { rowNo: number; fields: Record<string, string | null> };

/**
 * A bad row. rowNo 0 means the whole file. The code is #138's (bad_date, bad_amount, ...), and
 * raw are the row's cells as read (RowError.raw, stored as fields.raw in import_rows).
 */
export type ImportError = { rowNo: number; code: string; field: string | null; raw: Record<string, string> | null };

/** #138's bank summary. Null fields were not in the file. */
export type BankSummary = {
  openingBalance: string | null;
  closingBalance: string | null;
  currency: string | null;
  iban: string | null;
  fromDate: string | null;
  toDate: string | null;
  lineCount: number;
  order: "oldest_first" | "newest_first";
};

export type BatchView = {
  id: string;
  companyId: string;
  kind: ImportKind;
  fileName: string;
  status: BatchStatus;
  /** For a refused file: #138's ImportRefused code (bad_header, unsupported_file, ...). */
  failureCode: string | null;
  rows: ImportRow[];
  errors: ImportError[];
  summary: BankSummary | null;
};

export type BankAccountOption = { id: string; label: string };

export type IoErrorCode = "signedOut" | "invalid" | "notFound" | "fileType" | "excel" | "fileSize" | "fileEmpty" | "alreadyImported" | "notReady" | "done" | "failed";

export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; code: IoErrorCode };
