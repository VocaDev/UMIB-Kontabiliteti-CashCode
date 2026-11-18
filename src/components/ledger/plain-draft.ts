// The owner's plain draft (#118): what the form asks, and the checks it shares with the server.
// The shape follows #116's DraftInput for a manual draft: category + amount + VAT code + paid by.
// #116's build-lines turns it into balanced journal lines on the server.
import { checkPostingDate, isPostingAllowed, type PostingDateCheck } from "../ui/postingDate";
import { toCents } from "../../lib/money";

/** "out" = money out (an expense), "in" = money in. Same values as categories.direction. */
export type Direction = "in" | "out";
export type PaidBy = "cash" | "bank" | "unpaid";

export type FormCategory = { id: string; direction: Direction; labelSq: string; labelEn: string | null; defaultVatCodeId: string | null };
export type FormVatCode = { id: string; code: string };
export type FormPartner = { id: string; name: string };
export type PostingContext = { today: string; openMonths: string[]; sealedMonths: { month: string; sealedBy: string }[] };

/** Everything the form needs from the server. */
export type FormData = {
  companyId: string;
  categories: FormCategory[];
  vatCodes: FormVatCode[];
  partners: FormPartner[];
  posting: PostingContext;
};

export type PlainDraftInput = {
  companyId: string;
  source: "manual";
  direction: Direction;
  categoryId: string;
  partnerId: string | null;
  /** What was paid or received, VAT included, as a decimal string ("120.00"). */
  gross: string;
  /** Null when there is no VAT. */
  vatCodeId: string | null;
  /** ISO date. */
  entryDate: string;
  paidBy: PaidBy;
};

export type PlainDraftError = "signedOut" | "invalid" | "category" | "amount" | "date" | "sealed" | "paidBy" | "failed";
export type DraftResult = { ok: true; draftId: string } | { ok: false; code: PlainDraftError };
export type PostResult = { ok: true } | { ok: false; code: PlainDraftError };

/**
 * The VAT choices in plain words, by direction: 18%, 8% or none. The other codes (imports,
 * reverse charge, investment) need the accountant's form (#117).
 */
export const PLAIN_VAT: Record<Direction, { code: string; rate: "18" | "8" | "none" }[]> = {
  out: [
    { code: "in_18", rate: "18" },
    { code: "in_8", rate: "8" },
    { code: "in_vat_free", rate: "none" },
  ],
  in: [
    { code: "out_18", rate: "18" },
    { code: "out_8", rate: "8" },
    { code: "out_exempt", rate: "none" },
  ],
};

/** The VAT choices that exist in this database, with their ids. */
export function vatChoices(direction: Direction, vatCodes: FormVatCode[]) {
  return PLAIN_VAT[direction].flatMap((c) => {
    const found = vatCodes.find((v) => v.code === c.code);
    return found ? [{ ...c, id: found.id }] : [];
  });
}

/** The category's usual VAT code, if it is one of the plain choices. */
export function defaultVat(category: FormCategory | undefined, vatCodes: FormVatCode[]): string | null {
  if (!category?.defaultVatCodeId) return null;
  return vatChoices(category.direction, vatCodes).some((c) => c.id === category.defaultVatCodeId) ? category.defaultVatCodeId : null;
}

const MAX_CENTS = BigInt("999999999999999999"); // NUMERIC(18,2)
const PAID_BY: PaidBy[] = ["cash", "bank", "unpaid"];

/**
 * Checks a draft against the form's data. The form uses it to say why "Regjistro" is
 * blocked; the server runs it again, because a request can skip the form.
 */
export function checkPlainDraft(input: PlainDraftInput, data: Omit<FormData, "companyId" | "partners"> & { partners?: FormPartner[] }):
  | { ok: true; date: PostingDateCheck }
  | { ok: false; code: PlainDraftError } {
  const category = data.categories.find((c) => c.id === input.categoryId);
  if (!category || category.direction !== input.direction) return { ok: false, code: "category" };
  if (input.partnerId !== null && data.partners && !data.partners.some((p) => p.id === input.partnerId)) {
    return { ok: false, code: "invalid" };
  }
  let cents: bigint;
  try {
    cents = toCents(input.gross);
  } catch {
    return { ok: false, code: "amount" };
  }
  if (cents <= BigInt(0) || cents > MAX_CENTS) return { ok: false, code: "amount" };
  if (input.vatCodeId !== null && !vatChoices(input.direction, data.vatCodes).some((c) => c.id === input.vatCodeId)) {
    return { ok: false, code: "invalid" };
  }
  const date = checkPostingDate(input.entryDate, data.posting);
  if (date.kind === "sealed") return { ok: false, code: "sealed" };
  if (!isPostingAllowed(date)) return { ok: false, code: "date" };
  if (!PAID_BY.includes(input.paidBy)) return { ok: false, code: "paidBy" };
  // Money in can't be "not paid yet": that is an invoice to a customer ("Lësho faturë", #120).
  if (input.direction === "in" && input.paidBy === "unpaid") return { ok: false, code: "paidBy" };
  return { ok: true, date };
}
