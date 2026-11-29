// The error codes of seal_period (#178; notes/architecture.md, section 13) and their messages.
import type { MessageKey } from "../../components/shell/messages";

const DB_CODES = ["KX004", "KX006", "KX008", "KX009", "KX016"] as const;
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
  signedOut: "ledger.error.signedOut",
  invalid: "ledger.error.invalid",
  failed: "ledger.error.failed",
};
