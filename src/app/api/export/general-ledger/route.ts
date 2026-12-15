import { exportGeneralLedger } from "@/modules/exports/routes";

// GET ?period=YYYY-MM: the general ledger of one month as CSV, or as Excel with &format=xlsx (#353).
export const GET = exportGeneralLedger;
