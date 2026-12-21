// The owner's plain draft (#118): what the form asks, and the checks it shows before sending.
// PlainDraftInput is what the ledger module's savePlainDraft receives (#116); its parsePlainDraft
// and build-lines check it again on the server and turn it into balanced journal lines.
// Type-only import from the ledger module's index, so the tests don't load its server code.
import type { ActionResult, LedgerErrorCode, PaidBy, PlainDraftInput, UnpaidBillInput } from "../../modules/ledger";
import { checkPostingDate, isPostingAllowed, type PostingDateCheck } from "../ui/postingDate";
import { fromCents, toCents } from "../../lib/money";
import { splitGross } from "../../modules/ledger/bills-schema";
import type { IssueRateCode } from "../../modules/invoices/issue";

export type { ActionResult, LedgerErrorCode, PaidBy, PlainDraftInput, UnpaidBillInput };

/**
 * categories.direction, as in the database's category templates:
 * "in" is a purchase or an expense (Qiraja, Rryma), "out" is a sale or income.
 */
export type CategoryDirection = "in" | "out";
/** What the owner sees: money went out (an expense) or came in (a sale, income). */
export type Flow = "moneyOut" | "moneyIn";
export const FLOW_DIRECTION: Record<Flow, CategoryDirection> = { moneyOut: "in", moneyIn: "out" };

export type FormCategory = {
  id: string;
  direction: CategoryDirection;
  labelSq: string;
  labelEn: string | null;
  defaultVatCodeId: string | null;
};
/** rate: the percent valid today, read from vat_rates ("18"), or null for a code without a rate. */
export type FormVatCode = { id: string; code: string; rate?: string | null };
/** kind: partners.kind ("customer", "supplier" or "both"), so a sale lists customers only. */
export type FormPartner = { id: string; name: string; kind?: string };
export type PostingContext = { today: string; openMonths: string[]; sealedMonths: { month: string; sealedBy: string }[] };

/** Everything the form needs from the server. */
export type FormData = {
  companyId: string;
  categories: FormCategory[];
  vatCodes: FormVatCode[];
  partners: FormPartner[];
  posting: PostingContext;
  /** companies.vat_registered: without it, the form doesn't ask about VAT and sends none. */
  vatRegistered: boolean;
};

/** Why the form can't be sent yet. Shown next to "Regjistro"; never sent to the server. */
export type FormProblem = "category" | "amount" | "zeroAmount" | "rangeAmount" | "date" | "sealed" | "paidBy" | "vat" | "partner" | "supplier" | "customer" | "number" | "billTotal";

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

/**
 * An investment purchase (Pajisje, Automjete: the category's default is in_invest_*) keeps its own
 * codes for 18% and 8%, so it lands in the right box of the VAT books.
 */
const INVEST: Record<string, string> = { in_18: "in_invest_18", in_8: "in_invest_8" };

/**
 * The VAT choices that exist in this database, with their ids. Every choice is a real code, "Jo" too
 * (in_vat_free / out_exempt), so the entry shows in the VAT books. Pass the category for its investment codes.
 */
export function vatChoices(direction: CategoryDirection, vatCodes: FormVatCode[], category?: FormCategory) {
  const defaultCode = vatCodes.find((v) => v.id === category?.defaultVatCodeId)?.code ?? "";
  const invest = defaultCode.startsWith("in_invest_");
  return PLAIN_VAT[direction].flatMap((c) => {
    const code = invest ? (INVEST[c.code] ?? c.code) : c.code;
    const found = vatCodes.find((v) => v.code === code);
    return found ? [{ ...c, code, id: found.id }] : [];
  });
}

/** The category's usual VAT code, if it is one of its plain choices. */
export function defaultVat(category: FormCategory | undefined, vatCodes: FormVatCode[]): string | null {
  if (!category?.defaultVatCodeId) return null;
  return vatChoices(category.direction, vatCodes, category).some((c) => c.id === category.defaultVatCodeId) ? category.defaultVatCodeId : null;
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
 * blocked; the ledger module's parsePlainDraft and build-lines check it again on the server.
 */
export function checkPlainDraft(
  input: PlainDraftInput,
  data: Pick<FormData, "categories" | "vatCodes" | "partners" | "posting" | "vatRegistered">,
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
  if (cents === BigInt(0)) return { ok: false, problem: "zeroAmount" };
  if (cents < BigInt(0)) return { ok: false, problem: "amount" };
  if (cents > MAX_CENTS) return { ok: false, problem: "rangeAmount" };
  // A VAT-registered company answers "A ka TVSH?" (18%, 8% or "Jo"); one that isn't sends no VAT code.
  const choices = data.vatRegistered ? vatChoices(category.direction, data.vatCodes, category) : [];
  if (input.vatCodeId === null ? choices.length > 0 : !choices.some((c) => c.id === input.vatCodeId)) {
    return { ok: false, problem: "vat" };
  }
  const date = checkPostingDate(input.entryDate, data.posting);
  if (date.kind === "sealed") return { ok: false, problem: "sealed" };
  if (!isPostingAllowed(date)) return { ok: false, problem: "date" };
  if (!PAID_BY.includes(input.paidBy)) return { ok: false, problem: "paidBy" };
  return { ok: true, date };
}

export type PlainActions = {
  savePlainDraft: (input: PlainDraftInput) => Promise<ActionResult<{ draftId: string }>>;
  postDraft: (input: { draftId: string }) => Promise<ActionResult<{ entryId: string }>>;
};

/** What saveAndPost returns. On a failure, draftId is the draft saved so far, if any. */
export type RecordResult = { ok: true; draftId: string; entryId: string } | { ok: false; code: LedgerErrorCode; draftId: string | null };

/**
 * Saves the draft, then posts it. Pass the draftId of an earlier try: when the save worked but
 * the post failed (a closed month, no right, a lost connection), the retry saves into the same
 * draft (savePlainDraft replaces its lines) instead of making a second one that could be posted too.
 */
export async function saveAndPost(input: PlainDraftInput, draftId: string | null, actions: PlainActions): Promise<RecordResult> {
  let id = draftId;
  try {
    const saved = await actions.savePlainDraft({ ...input, id });
    if (!saved.ok) return { ok: false, code: saved.code, draftId: id };
    id = saved.data.draftId;
    const posted = await actions.postDraft({ draftId: id });
    if (!posted.ok) return { ok: false, code: posted.code, draftId: id };
    return { ok: true, draftId: id, entryId: posted.data.entryId };
  } catch {
    // A lost connection, for example: a message next to the button, not the error page.
    return { ok: false, code: "failed", draftId: id };
  }
}

/**
 * An expense whose VAT is deducted needs its supplier (#387): the purchase book asks for the NUI, and without it the
 * month couldn't be declared. Checked after checkPlainDraft. An expense without VAT needs none.
 */
export function needsSupplier(input: Pick<PlainDraftInput, "categoryId" | "vatCodeId">, data: Pick<FormData, "categories" | "vatCodes">): boolean {
  const category = data.categories.find((c) => c.id === input.categoryId);
  if (category?.direction !== "in" || !input.vatCodeId) return false;
  return vatChoices("in", data.vatCodes, category).some((c) => c.id === input.vatCodeId && c.rate !== "none");
}

/** "Ende s'e kam paguar" (#157, part C): saveUnpaidBill of @/modules/ledger. */
export type SaveUnpaidBill = (input: UnpaidBillInput) => Promise<ActionResult<{ invoiceId: string; entryId: string }>>;

/**
 * An unpaid bill also needs the supplier and the bill's number, which a purchase invoice keeps.
 * Checked after checkPlainDraft; the amount is then the amount without VAT.
 */
export function checkUnpaidBill(input: PlainDraftInput, number: string, vatCodes: FormVatCode[] = []): FormProblem | null {
  if (!input.partnerId) return "supplier";
  if (!number.trim()) return "number";
  if (billPreview(input, vatCodes)?.exact === false) return "billTotal";
  return null;
}

/** The plain form's answer as an unpaid bill. */
export function toUnpaidBill(input: PlainDraftInput, number: string): UnpaidBillInput {
  return {
    companyId: input.companyId, categoryId: input.categoryId, partnerId: input.partnerId ?? "", number: number.trim(),
    issueDate: input.entryDate, gross: input.amount, vatCodeId: input.vatCodeId, description: input.description,
  };
}

// ---- A manual sale not paid yet (B95) ----

/** issueInvoice of @/modules/invoices/issue-actions (B11): a sales invoice, posted by post_invoice. */
export type IssueUnpaidSale = (input: IssueInput) => Promise<{ ok: true; number: string; gross: string } | { ok: false; code: string }>;
export type IssueInput = {
  companyId: string; requestId: string; customerId: string; categoryId: string; issueDate: string; dueDate: null;
  lines: { description: string; net: string; rateCode: IssueRateCode | null }[];
};

/** The plain form's sale VAT codes as the invoice's rate codes: "Jo" is exempt, as on "Lësho faturë". */
const SALE_RATE: Record<string, IssueRateCode> = { out_18: "standard", out_8: "reduced", out_exempt: "exempt" };

/** A partner a sales invoice may go to. Without a kind (older data), it is listed. */
export const isCustomer = (p: FormPartner) => !p.kind || p.kind === "customer" || p.kind === "both";

/** A sale not paid yet needs the customer; the total must split exactly, as for an unpaid bill. */
export function checkUnpaidSale(input: PlainDraftInput, vatCodes: FormVatCode[] = []): FormProblem | null {
  if (!input.partnerId) return "customer";
  if (billPreview(input, vatCodes)?.exact === false) return "billTotal";
  return null;
}

/**
 * The plain form's sale as a one-line sales invoice. The amount typed is the total with VAT, so the line's
 * amount is the net that post_invoice turns back into that total. null while the amount doesn't split.
 */
export function toUnpaidSale(input: PlainDraftInput, requestId: string, vatCodes: FormVatCode[]): IssueInput | null {
  const split = billPreview(input, vatCodes);
  if (!split?.exact || !input.partnerId) return null;
  const code = vatCodes.find((v) => v.id === input.vatCodeId)?.code;
  const rateCode = input.vatCodeId === null ? null : (code && SALE_RATE[code]) || null;
  if (input.vatCodeId !== null && !rateCode) return null;
  return {
    companyId: input.companyId, requestId, customerId: input.partnerId, categoryId: input.categoryId,
    issueDate: input.entryDate, dueDate: null,
    lines: [{ description: input.description, net: fromCents(split.net), rateCode }],
  };
}

/**
 * Net, VAT and total of an unpaid bill as post_invoice will post them, for the form to show before posting
 * (B38). null until the amount is a valid total. `exact` is false for a total no net can give at that rate.
 */
export function billPreview(input: Pick<PlainDraftInput, "amount" | "vatCodeId">, vatCodes: FormVatCode[]) {
  let gross: bigint;
  try {
    gross = toCents(input.amount);
  } catch {
    return null;
  }
  if (gross <= BigInt(0)) return null;
  const rate = vatCodes.find((v) => v.id === input.vatCodeId)?.rate;
  return splitGross(gross, rate ? toCents(rate) : null);
}
