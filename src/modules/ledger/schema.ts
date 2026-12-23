// Input checks for drafts (#116). Every form fills the same DraftInput: the owner's plain form,
// the accountant's lines form, an AI draft that was changed, the opening balances.
// Amounts are strings ("120.50") and become integer cents here. They never pass through Number().
import { parseDateInput } from "../../components/ui/postingDate";
import { isRentDecision, type RentDecision } from "./rent-schema";
import { fromCents, sumCents, toCents } from "../../lib/money";
import type { LedgerErrorCode } from "./errors";

export const DRAFT_SOURCES = ["manual", "opening"] as const;
export const VAT_ROLES = ["base", "tax"] as const;
export const PAID_BY = ["cash", "bank", "unpaid"] as const;

export type DraftSource = (typeof DRAFT_SOURCES)[number];
export type VatRole = (typeof VAT_ROLES)[number];
export type PaidBy = (typeof PAID_BY)[number];

export type DraftLineInput = {
  accountId: string;
  partnerId: string | null;
  /** A database decimal string such as "120.00". Exactly one of debit and credit is above zero. */
  debit: string;
  credit: string;
  description: string | null;
  /** Both or neither of the two VAT fields. */
  vatCodeId: string | null;
  vatRole: VatRole | null;
};

export type DraftInput = {
  /** null: a new draft. An id: replace that draft's fields and lines (only while it is still a draft). */
  id: string | null;
  companyId: string;
  /** ISO date. */
  entryDate: string;
  description: string;
  source: DraftSource;
  partnerId: string | null;
  categoryId: string | null;
  documentId: string | null;
  lines: DraftLineInput[];
};

/** What the owner's plain form sends: the answer to "what, how much, VAT, how was it paid". */
export type PlainDraftInput = {
  id: string | null;
  companyId: string;
  entryDate: string;
  description: string;
  categoryId: string;
  /** What was paid, VAT included, as on the receipt. */
  amount: string;
  vatCodeId: string | null;
  paidBy: PaidBy;
  partnerId: string | null;
  documentId: string | null;
  /** Only for rent (#392): hold the tax back, or the landlord is exempt. Without it, Muaji asks later. */
  rentTax?: RentDecision;
};

export type ParseError = Extract<LedgerErrorCode, "invalid" | "KX001" | "KX002" | "KX007">;
export type Parsed<T> = { ok: true; data: T } | { ok: false; code: ParseError };

const bad = { ok: false, code: "invalid" } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AMOUNT = /^\d{1,16}(\.\d{1,2})?$/;
const MAX_LINES = 100;
const MAX_TEXT = 500;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const uuid = (v: unknown): string | null => (typeof v === "string" && UUID.test(v) ? v.toLowerCase() : null);
const optionalUuid = (v: unknown): string | null | undefined => (v == null ? null : (uuid(v) ?? undefined));
const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t && t.length <= max ? t : null;
};
const optionalText = (v: unknown): string | null | undefined => (v == null || v === "" ? null : (text(v, MAX_TEXT) ?? undefined));

/** "120.5" becomes "120.50". Returns null for anything that is not an amount with at most 2 decimals. */
function amountString(v: unknown): string | null {
  if (typeof v !== "string" || !AMOUNT.test(v.trim())) return null;
  return fromCents(toCents(v.trim()));
}

function parseLine(raw: unknown): Parsed<DraftLineInput> {
  if (!isObject(raw)) return bad;
  const accountId = uuid(raw.accountId);
  const partnerId = optionalUuid(raw.partnerId);
  const vatCodeId = optionalUuid(raw.vatCodeId);
  const description = optionalText(raw.description);
  const vatRole = raw.vatRole == null ? null : (VAT_ROLES as readonly unknown[]).includes(raw.vatRole) ? (raw.vatRole as VatRole) : undefined;
  if (!accountId || partnerId === undefined || vatCodeId === undefined || description === undefined || vatRole === undefined) return bad;
  // The VAT code and the VAT role come together, as the database requires.
  if ((vatCodeId === null) !== (vatRole === null)) return bad;

  const debit = amountString(raw.debit ?? "0");
  const credit = amountString(raw.credit ?? "0");
  if (debit === null || credit === null) return { ok: false, code: "KX007" };
  // One side per line, and above zero.
  if ((toCents(debit) > BigInt(0)) === (toCents(credit) > BigInt(0))) return { ok: false, code: "KX007" };

  return { ok: true, data: { accountId, partnerId, debit, credit, description, vatCodeId, vatRole } };
}

/** The debit and credit checks of post_entry, repeated so the screen sees the problem before it asks the database. */
export function checkBalanced(lines: DraftLineInput[]): "KX001" | "KX002" | null {
  if (lines.length < 2) return "KX002";
  return sumCents(lines.map((l) => l.debit)) === sumCents(lines.map((l) => l.credit)) ? null : "KX001";
}

function parseCommon(raw: Record<string, unknown>) {
  const id = optionalUuid(raw.id);
  const companyId = uuid(raw.companyId);
  const entryDate = typeof raw.entryDate === "string" ? parseDateInput(raw.entryDate) : null;
  const description = text(raw.description, MAX_TEXT);
  const partnerId = optionalUuid(raw.partnerId);
  const documentId = optionalUuid(raw.documentId);
  if (id === undefined || !companyId || !entryDate || !description || partnerId === undefined || documentId === undefined) return null;
  return { id, companyId, entryDate, description, partnerId, documentId };
}

/** Reads a draft from a form. It checks the shape, the amounts and debit = credit, in integer cents. */
export function parseDraft(input: unknown): Parsed<DraftInput> {
  if (!isObject(input)) return bad;
  const common = parseCommon(input);
  const categoryId = optionalUuid(input.categoryId);
  const source = (DRAFT_SOURCES as readonly unknown[]).includes(input.source) ? (input.source as DraftSource) : null;
  if (!common || categoryId === undefined || !source || !Array.isArray(input.lines) || input.lines.length > MAX_LINES) return bad;

  const lines: DraftLineInput[] = [];
  for (const raw of input.lines) {
    const line = parseLine(raw);
    if (!line.ok) return line;
    lines.push(line.data);
  }
  const unbalanced = checkBalanced(lines);
  if (unbalanced) return { ok: false, code: unbalanced };
  return { ok: true, data: { ...common, categoryId, source, lines } };
}

/** Reads the owner's plain form. The lines are built later, by buildLines, from the category and the posting accounts. */
export function parsePlainDraft(input: unknown): Parsed<PlainDraftInput> {
  if (!isObject(input)) return bad;
  const common = parseCommon(input);
  const categoryId = uuid(input.categoryId);
  const vatCodeId = optionalUuid(input.vatCodeId);
  const paidBy = (PAID_BY as readonly unknown[]).includes(input.paidBy) ? (input.paidBy as PaidBy) : null;
  if (!common || !categoryId || vatCodeId === undefined || !paidBy) return bad;
  const amount = amountString(input.amount);
  if (amount === null || toCents(amount) <= BigInt(0)) return { ok: false, code: "KX007" };
  if (input.rentTax != null && !isRentDecision(input.rentTax)) return bad;
  return { ok: true, data: { ...common, categoryId, amount, vatCodeId, paidBy, ...(isRentDecision(input.rentTax) ? { rentTax: input.rentTax } : {}) } };
}

/** The id of a draft, for post and reject. */
export function parseDraftId(input: unknown): Parsed<{ draftId: string }> {
  const draftId = isObject(input) ? uuid(input.draftId) : null;
  return draftId ? { ok: true, data: { draftId } } : bad;
}

/** How many drafts one "Mirato të sigurtat" may send: the page lists at most this many. */
export const MAX_BULK_DRAFTS = 200;

/** The drafts of one "Mirato të sigurtat": 1 to MAX_BULK_DRAFTS ids, each once. */
export function parseDraftIds(input: unknown): Parsed<{ draftIds: string[] }> {
  const raw = isObject(input) && Array.isArray(input.draftIds) ? input.draftIds : null;
  if (!raw || raw.length === 0 || raw.length > MAX_BULK_DRAFTS) return bad;
  const ids = raw.map(uuid);
  if (ids.some((id) => id === null)) return bad;
  return { ok: true, data: { draftIds: [...new Set(ids as string[])] } };
}

/** The jsonb that save_draft receives (contract with #108, section "save_draft"). Keys are snake_case. */
export function toDbDraft(d: DraftInput) {
  return {
    id: d.id,
    company_id: d.companyId,
    entry_date: d.entryDate,
    description: d.description,
    source: d.source,
    partner_id: d.partnerId,
    category_id: d.categoryId,
    document_id: d.documentId,
    lines: d.lines.map((l) => ({
      account_id: l.accountId,
      partner_id: l.partnerId,
      debit: l.debit,
      credit: l.credit,
      description: l.description,
      vat_code_id: l.vatCodeId,
      vat_role: l.vatRole,
    })),
  };
}

const MAX_REASON = 200;

/** Storno: the entry to reverse, the date of the reversing entry and the reason, which is required. */
export function parseReversal(input: unknown): Parsed<{ entryId: string; entryDate: string; reason: string }> {
  if (!isObject(input)) return bad;
  const entryId = uuid(input.entryId);
  const entryDate = typeof input.entryDate === "string" ? parseDateInput(input.entryDate) : null;
  const reason = text(input.reason, MAX_REASON);
  return entryId && entryDate && reason ? { ok: true, data: { entryId, entryDate, reason } } : bad;
}
