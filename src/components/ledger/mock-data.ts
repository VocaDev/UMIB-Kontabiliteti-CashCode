// MOCK ONLY, until #116 is merged. The form's data (categories, VAT codes, suppliers, the open
// months) in the shapes of the tables, and an in-memory list of the drafts it saves.
// Delete this file and mock-actions.ts when the pages use src/modules/ledger.
import type { CategoryDirection, FormData, PlainDraftInput, PostingContext } from "./plain-draft";

const pad = (n: number) => String(n).padStart(2, "0");

/** Today in Kosovo, as an ISO date. */
export function kosovoToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Belgrade" }).format(now);
}

function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

/** The current and the previous month are open; the one before is sealed. */
export function mockPosting(today: string): PostingContext {
  const current = today.slice(0, 7);
  return {
    today,
    openMonths: [shiftMonth(current, -1), current],
    sealedMonths: [{ month: shiftMonth(current, -2), sealedBy: "Kontabilisti" }],
  };
}

const VAT_CODES = ["in_18", "in_8", "in_vat_free", "out_18", "out_8", "out_exempt"].map((code) => ({ id: `vat-${code}`, code }));

// A few of the category templates of the database (20261114150000_companies_periods.sql):
// "in" is a purchase or an expense, "out" is a sale or income.
const CATEGORIES: FormData["categories"] = [
  { id: "cat-goods", direction: "in", labelSq: "Mallra për rishitje", labelEn: "Goods for resale", defaultVatCodeId: "vat-in_18" },
  { id: "cat-rent", direction: "in", labelSq: "Qiraja", labelEn: "Rent", defaultVatCodeId: "vat-in_18" },
  { id: "cat-power", direction: "in", labelSq: "Rryma", labelEn: "Electricity", defaultVatCodeId: "vat-in_8" },
  { id: "cat-water", direction: "in", labelSq: "Uji", labelEn: "Water", defaultVatCodeId: "vat-in_8" },
  { id: "cat-fuel", direction: "in", labelSq: "Karburanti dhe transporti", labelEn: "Fuel and transport", defaultVatCodeId: "vat-in_18" },
  { id: "cat-phone", direction: "in", labelSq: "Telefoni dhe interneti", labelEn: "Telephone and internet", defaultVatCodeId: "vat-in_18" },
  { id: "cat-bank", direction: "in", labelSq: "Komisione bankare", labelEn: "Bank charges", defaultVatCodeId: null },
  { id: "cat-other-in", direction: "in", labelSq: "Shpenzime të tjera", labelEn: "Other expenses", defaultVatCodeId: "vat-in_18" },
  { id: "cat-sales", direction: "out", labelSq: "Shitje produktesh", labelEn: "Product sales", defaultVatCodeId: "vat-out_18" },
  { id: "cat-services", direction: "out", labelSq: "Shërbime", labelEn: "Services", defaultVatCodeId: "vat-out_18" },
  { id: "cat-other-out", direction: "out", labelSq: "Të ardhura të tjera", labelEn: "Other income", defaultVatCodeId: null },
];

const PARTNERS = [
  { id: "part-1", name: "Pronat Gashi SH.P.K." },
  { id: "part-2", name: "KEDS" },
  { id: "part-3", name: "Mulliri Drini SH.P.K." },
  { id: "part-4", name: "IPKO" },
];

/** The form's data for one company. `directions` limits the categories (Shpenzimet: "in" only). */
export function mockFormData(companyId: string, directions: CategoryDirection[] = ["in", "out"], today = kosovoToday()): FormData {
  return {
    companyId,
    categories: CATEGORIES.filter((c) => directions.includes(c.direction)),
    vatCodes: VAT_CODES,
    partners: PARTNERS,
    posting: mockPosting(today),
  };
}

export type MockDraft = PlainDraftInput & { id: string; status: "draft" | "posted" };

// Kept on globalThis so a dev reload doesn't empty it.
const holder = globalThis as unknown as { __kontixManualDrafts?: Map<string, MockDraft> };
export const mockDrafts: Map<string, MockDraft> = (holder.__kontixManualDrafts ??= new Map());
