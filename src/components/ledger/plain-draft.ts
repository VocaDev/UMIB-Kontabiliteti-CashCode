// The owner's plain draft (#118): what the form asks, and the checks it shares with the server.
// The shapes follow #116 (src/modules/ledger, PRs #141 and #142): PlainDraftInput is what
// savePlainDraft receives, and the server's build-lines turns it into balanced journal lines.
// TODO(#116): import PlainDraftInput, ActionResult and LedgerErrorCode from @/modules/ledger
// once it is merged, and delete the copies here.
import { checkPostingDate, isPostingAllowed, type PostingDateCheck } from "../ui/postingDate";
import { toCents } from "../../lib/money";

/**
 * categories.direction, as in the database's category templates:
 * "in" is a purchase or an expense (Qiraja, Rryma), "out" is a sale or income.
 */
export type CategoryDirection = "in" | "out";
/** What the owner sees: money went out (an expense) or came in (a sale, income). */
export type Flow = "moneyOut" | "moneyIn";
export const FLOW_DIRECTION: Record<Flow, CategoryDirection> = { moneyOut: "in", moneyIn: "out" };

export type PaidBy = "cash" | "bank" | "unpaid";

export type FormCategory = {
  id: string;
  direction: CategoryDirection;
  labelSq: string;
  labelEn: string | null;
  defaultVatCodeId: string | null;
};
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

/** A copy of PlainDraftInput from #141. */
export type PlainDraftInput = {
  /** Null for a new draft. */
  id: string | null;
  companyId: string;
  /** ISO date. */
  entryDate: string;
  description: string;
  categoryId: string;
  /** What was paid, VAT included, as on the receipt: a decimal string ("120.00"). */
  amount: string;
  /** Null when there is no VAT. */
  vatCodeId: string | null;
  paidBy: PaidBy;
  partnerId: string | null;
  /** The photographed document this draft is typed from ("Plotëso me dorë"), if any. */
  documentId: string | null;
};

/** A copy of LedgerErrorCode and ActionResult from #141. */
export type LedgerErrorCode =
  | "KX001" | "KX002" | "KX003" | "KX004" | "KX005" | "KX006" | "KX007"
  | "KX008" | "KX009" | "KX010" | "KX011" | "KX012" | "KX013"
  | "signedOut" | "invalid" | "vat" | "failed";
export type ActionResult<T> = { ok: true; data: T } | { ok: false; code: LedgerErrorCode };

/** Why the form can't be sent yet. Shown next to "Regjistro"; never sent to the server. */
export type FormProblem = "category" | "amount" | "date" | "sealed" | "paidBy" | "vat" | "partner";

/**
 * The VAT choices in plain words, by category direction: 18%, 8% or none. The other codes
 * (imports, reverse charge, investment) need the accountant's form (#117).
 */
export const PLAIN_VAT: Record<CategoryDirection, { code: string; rate: "18" | "8" | "none" }[]> = {
  in: [
    { code: "in_18", rate: "18" },
    { code: "in_8", rate: "8" },
    { code: "in_vat_free", rate: "none" },
  ],
  out: [
    { code: "out_18", rate: "18" },
    { code: "out_8", rate: "8" },
    { code: "out_exempt", rate: "none" },
  ],
};

/** The VAT choices that exist in this database, with their ids. */
export function vatChoices(direction: CategoryDirection, vatCodes: FormVatCode[]) {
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

/**
 * The journal description, written for the owner: the category, and the supplier if there is one
 * ("Qiraja · Pronat Gashi SH.P.K."). Always in Albanian, like the rest of the books.
 */
export function describe(category: FormCategory, partner: FormPartner | undefined): string {
  return partner ? `${category.labelSq} · ${partner.name}` : category.labelSq;
}

const MAX_CENTS = BigInt("999999999999999999"); // NUMERIC(18,2)
const PAID_BY: PaidBy[] = ["cash", "bank", "unpaid"];

/**
 * Checks a draft against the form's data. The form uses it to say why "Regjistro" is
 * blocked; the mock server runs it again (#141's parsePlainDraft and build-lines do it for real).
 */
export function checkPlainDraft(
  input: PlainDraftInput,
  data: Pick<FormData, "categories" | "vatCodes" | "partners" | "posting">,
): { ok: true; date: PostingDateCheck } | { ok: false; problem: FormProblem } {
  const category = data.categories.find((c) => c.id === input.categoryId);
  if (!category) return { ok: false, problem: "category" };
  if (input.partnerId !== null && !data.partners.some((p) => p.id === input.partnerId)) return { ok: false, problem: "partner" };
  let cents: bigint;
  try {
    cents = toCents(input.amount);
  } catch {
    return { ok: false, problem: "amount" };
  }
  if (cents <= BigInt(0) || cents > MAX_CENTS) return { ok: false, problem: "amount" };
  if (input.vatCodeId !== null && !vatChoices(category.direction, data.vatCodes).some((c) => c.id === input.vatCodeId)) {
    return { ok: false, problem: "vat" };
  }
  const date = checkPostingDate(input.entryDate, data.posting);
  if (date.kind === "sealed") return { ok: false, problem: "sealed" };
  if (!isPostingAllowed(date)) return { ok: false, problem: "date" };
  if (!PAID_BY.includes(input.paidBy)) return { ok: false, problem: "paidBy" };
  return { ok: true, date };
}

/** What a form problem becomes when the server finds it (the mock uses #141's codes). */
export const PROBLEM_CODE: Record<FormProblem, LedgerErrorCode> = {
  category: "invalid",
  partner: "invalid",
  amount: "KX007",
  vat: "vat",
  sealed: "KX004",
  date: "KX005",
  paidBy: "invalid",
};
