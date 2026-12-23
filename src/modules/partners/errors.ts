// The messages of savePartner's and saveSupplierNui's codes.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import type { MessageKey } from "../../components/shell/messages";
import type { SavePartnerResult } from "./actions";

export const PARTNER_ERRORS: Record<Extract<SavePartnerResult, { ok: false }>["code"], MessageKey> = {
  name: "partners.error.name",
  nameTooLong: "partners.error.nameTooLong",
  nui: "company.err.badNui",
  kind: "partners.error.kind",
  vatNumber: "partners.error.vatNumber",
  signedOut: "data.signedOut",
  unauthorized: "ledger.error.KX006",
  duplicateNui: "partners.error.duplicateNui",
  notFound: "partners.error.notFound",
  failed: "partners.error.failed",
};
