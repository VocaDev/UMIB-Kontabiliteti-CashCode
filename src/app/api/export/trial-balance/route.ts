import { exportTrialBalance } from "@/modules/exports/routes";

// GET ?period=YYYY-MM: the trial balance at the end of one month as CSV (#125).
export const GET = exportTrialBalance;
