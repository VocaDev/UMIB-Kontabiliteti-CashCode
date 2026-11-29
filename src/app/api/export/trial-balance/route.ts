import { exportTrialBalance } from "@/modules/exports/routes";

// GET ?period=YYYY-MM: the trial balance at the end of one month as CSV (#125), or as Excel with &format=xlsx (#183).
export const GET = exportTrialBalance;
