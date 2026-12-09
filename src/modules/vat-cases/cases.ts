// The VAT special cases (#217): the VAT codes the screen's answers lead to, and where a case goes in ATK's
// books (notes/kosovo-rules.md). The database builds and checks the entry; this only names the choices.

/** A service bought abroad (the reverse charge), and goods imported at 18% or 8%. */
export const PURCHASE_CODES = ["rc_services_abroad", "in_import_18", "in_import_8"] as const;

/** Why a sale has no VAT, and the VAT code of each reason. */
export const SALE_REASONS = {
  export: "out_export",
  servicesAbroad: "out_services_abroad",
  exemptCredit: "out_exempt_credit",
  exemptNoCredit: "out_exempt",
} as const;
export type SaleReason = keyof typeof SALE_REASONS;

export const CASE_CODES = [...PURCHASE_CODES, ...Object.values(SALE_REASONS)] as const;
export type CaseCode = (typeof CASE_CODES)[number];
export type CaseKind = "reverse_charge" | "import" | "exempt";

export const isCaseCode = (value: unknown): value is CaseCode => CASE_CODES.includes(value as CaseCode);

export function kindOf(code: CaseCode): CaseKind {
  if (code === "rc_services_abroad") return "reverse_charge";
  return code.startsWith("in_import_") ? "import" : "exempt";
}

export type BookPlace = { book: "sales" | "purchases"; column: string; id: string | null };

// Column 4 when the partner has no NUI, as the export writes it (src/modules/exports/books.ts).
const SPECIAL_IDS: Record<string, string> = {
  "LSH 28": "6", "LSH 11": "3", "LSH 10a": "2", "LB 65": "11", "LB 35": "8", "LB 37": "8",
};

/** "LSH 28, LB 65" (vat_codes.atk_box) → the sales book's column 28 with code 6, the purchase book's 65 with 11. */
export function bookPlaces(atkBox: string): BookPlace[] {
  return atkBox.split(",").map((box) => box.trim()).filter(Boolean).map((box) => {
    const [book, column] = box.split(" ");
    return { book: book === "LSH" ? "sales" : "purchases", column, id: SPECIAL_IDS[box] ?? null };
  });
}
