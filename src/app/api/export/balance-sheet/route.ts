import { exportBalanceSheet } from "@/modules/exports/routes";

// GET ?period=YYYY-MM&format=xlsx: the balance sheet at the end of one month, as Excel or CSV (#183).
export const GET = exportBalanceSheet;
