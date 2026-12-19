// The error codes of seal_period (#178; notes/architecture.md, section 13) and their messages.
import type { MessageKey } from "../../components/shell/messages";

const DB_CODES = ["KX004", "KX006", "KX008", "KX009", "KX016", "KX026"] as const;
export type SealErrorCode = (typeof DB_CODES)[number] | "signedOut" | "invalid" | "failed";

/** The database raises the code as the message. Anything else becomes "failed" and its text is not passed on. */
export function sealErrorCode(error: { message?: string }): SealErrorCode {
  return DB_CODES.find((code) => code === error.message) ?? "failed";
}

export const SEAL_ERROR_KEYS: Record<SealErrorCode, MessageKey> = {
  KX004: "period.seal.error.KX004", // here it means "already sealed"
  KX006: "ledger.error.KX006",
  KX008: "ledger.error.KX008",
  KX009: "ledger.error.KX009",
  KX016: "errors.KX016",
  KX026: "period.seal.error.KX026",
  signedOut: "ledger.error.signedOut",
  invalid: "ledger.error.invalid",
  failed: "ledger.error.failed",
};

// The error codes of close_year (#229), for "Mbylle vitin" (#238). year_close_check says what blocks; KX024 is
// everything on its list that has no code of its own.
const YEAR_DB_CODES = ["KX004", "KX006", "KX007", "KX008", "KX010", "KX017", "KX024"] as const;
export type CloseYearErrorCode = (typeof YEAR_DB_CODES)[number] | "signedOut" | "invalid" | "failed";

/** Like sealErrorCode: only the exact code is passed on, anything else is "failed". */
export function closeYearErrorCode(error: { message?: string }): CloseYearErrorCode {
  return YEAR_DB_CODES.find((code) => code === error.message) ?? "failed";
}

export const CLOSE_YEAR_ERROR_KEYS: Record<CloseYearErrorCode, MessageKey> = {
  KX004: "year.close.error.KX004", // here it means "December is sealed already"
  KX006: "year.close.error.KX006", // only the admin
  KX007: "ledger.error.invalid",
  KX008: "year.close.error.KX008",
  KX010: "year.close.error.KX010",
  KX017: "year.close.error.KX017",
  KX024: "year.close.error.KX024",
  signedOut: "ledger.error.signedOut",
  invalid: "ledger.error.invalid",
  failed: "ledger.error.failed",
};

// The error codes of reopen_period and approve_period_reopen (#352). KX025: the month is in a closed year.
const REOPEN_DB_CODES = ["KX006", "KX008", "KX010", "KX016", "KX022", "KX025"] as const;
export type ReopenErrorCode = (typeof REOPEN_DB_CODES)[number] | "signedOut" | "invalid" | "failed";

/** Like sealErrorCode: only the exact code is passed on, anything else is "failed". */
export function reopenErrorCode(error: { message?: string }): ReopenErrorCode {
  return REOPEN_DB_CODES.find((code) => code === error.message) ?? "failed";
}

export const REOPEN_ERROR_KEYS: Record<ReopenErrorCode, MessageKey> = {
  KX006: "ledger.error.KX006",
  KX008: "period.reopen.error.KX008", // here it means "a later month is sealed"
  KX010: "period.reopen.error.KX010", // here it means "a request already waits, or was answered"
  KX016: "errors.KX016",
  KX022: "period.reopen.error.KX022", // here it means "already open"
  KX025: "period.reopen.error.KX025",
  signedOut: "ledger.error.signedOut",
  invalid: "ledger.error.invalid",
  failed: "ledger.error.failed",
};

// The error codes of send_month_report (#298) and their messages. KX022: the month isn't sealed yet. KX023: too many in an hour (#231).
const REPORT_DB_CODES = ["KX006", "KX007", "KX010", "KX022", "KX023"] as const;
export type ReportErrorCode = (typeof REPORT_DB_CODES)[number] | "signedOut" | "invalid" | "failed";

/** Like sealErrorCode: only the exact code is passed on, anything else is "failed". */
export function reportErrorCode(error: { message?: string }): ReportErrorCode {
  return REPORT_DB_CODES.find((code) => code === error.message) ?? "failed";
}

export const REPORT_ERROR_KEYS: Record<ReportErrorCode, MessageKey> = {
  KX006: "ledger.error.KX006",
  KX007: "period.report.error.KX007", // here it means "the note is too long"
  KX010: "period.report.error.KX010",
  KX022: "period.report.error.KX022",
  KX023: "period.report.error.KX023",
  signedOut: "ledger.error.signedOut",
  invalid: "ledger.error.invalid",
  failed: "ledger.error.failed",
};
