import { exportVatBook } from "@/modules/exports/routes";

// GET ?book=sales|purchases&period=YYYY-MM: a VAT book as CSV for ATK's EDI (#125), or as Excel with &format=xlsx (#183).
export const GET = exportVatBook;
