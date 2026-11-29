import { exportIncomeStatement } from "@/modules/exports/routes";

// GET ?period=YYYY-MM&format=xlsx: the income statement of one month, as Excel or CSV (#183).
export const GET = exportIncomeStatement;
