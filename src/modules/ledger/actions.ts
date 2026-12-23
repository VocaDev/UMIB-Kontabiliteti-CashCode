"use server";

// The server side every form calls to save, post and reject a draft (#116).
// The five steps of notes/architecture.md, section 5: get the user, check the input, call the database
// as that user, return { ok } or { ok: false, code }, refresh the pages.
// The database is the check that counts: posting goes only through post_draft (and so ledger_post_entry).
// This file is the one place that names the functions of #108; see "Contract with #108" in the PR.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { fromCents, toCents } from "../../lib/money";
import { createClient } from "../../lib/supabase/server";
import { parseBalancePayment, parseBillPayment, parseUnpaidBill, splitGross } from "./bills-schema";
import { buildLines, checkVat, resolveVat, type PostingAccounts, type VatCodeRow, type VatRateRow } from "./build-lines";
import { fromDbError, isFinalRefusal, type ActionResult, type LedgerErrorCode } from "./errors";
import { RENT_ACCOUNT, RENT_TAX_ACCOUNT, rentRateOn, type RentDecision, type TaxRateRow } from "./rent-schema";
import { parseDraft, parseDraftId, parseDraftIds, parsePlainDraft, parseReversal, toDbDraft, type DraftInput, type PlainDraftInput } from "./schema";

type Supabase = Awaited<ReturnType<typeof createClient>>;

// The pages that show the books. A posted draft changes the journal, the balances and the inbox (a hand-written sale shows on Shitjet).
const PAGES = ["/approve", "/journal", "/expenses", "/sales", "/business-documents", "/business-summary", "/business-bank", "/business-reports", "/month"];
const refresh = () => PAGES.forEach((p) => revalidatePath(p));

async function asUser<T, C extends string = LedgerErrorCode>(
  work: (supabase: Supabase) => Promise<ActionResult<T, C | LedgerErrorCode>>,
): Promise<ActionResult<T, C | LedgerErrorCode>> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return { ok: false, code: "signedOut" };
    return await work(supabase);
  } catch (error) {
    // Only the error's name reaches the log, never an amount or a description.
    console.error("ledger action failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
}

/** The VAT codes with the rate valid on the date, read as the user. Tiny reference tables, filtered here. */
async function loadVat(supabase: Supabase, date: string) {
  const [codes, rates] = await Promise.all([
    supabase.from("vat_codes").select("id, kind, vat_rate_code"),
    supabase.from("vat_rates").select("code, rate, valid_from, valid_to"),
  ]);
  if (codes.error || rates.error) return null;
  return resolveVat(codes.data as VatCodeRow[], rates.data as VatRateRow[], date);
}

/** The VAT of a draft's lines at the rates of its date: null when it fits, else why not. */
async function vatProblem(supabase: Supabase, draft: DraftInput): Promise<"vat" | "failed" | null> {
  if (!draft.lines.some((l) => l.vatCodeId)) return null;
  const vat = await loadVat(supabase, draft.entryDate);
  if (!vat) return "failed";
  return checkVat(draft.lines, vat) ? null : "vat";
}

async function persist(supabase: Supabase, draft: DraftInput): Promise<ActionResult<{ draftId: string }>> {
  const problem = await vatProblem(supabase, draft);
  if (problem) return { ok: false, code: problem };
  const { data, error } = await supabase.rpc("save_draft", { p_draft: toDbDraft(draft) });
  if (error) return { ok: false, code: fromDbError(error) };
  if (typeof data !== "string") return { ok: false, code: "failed" };
  refresh();
  return { ok: true, data: { draftId: data } };
}

/**
 * Saves and posts a form's entry in one step (#388): record_draft does both in one transaction, so a refused
 * entry (a sealed or a declared month) leaves no draft that blocks the month's close. The form gives the id and
 * sends the same one on a retry: when the first try did post and only its answer was lost, that is KX010.
 */
async function record(supabase: Supabase, draft: DraftInput): Promise<ActionResult<{ entryId: string }>> {
  if (!draft.id) return { ok: false, code: "invalid" };
  const problem = await vatProblem(supabase, draft);
  if (problem) return { ok: false, code: problem };
  const { data, error } = await supabase.rpc("record_draft", { p_draft_id: draft.id, p_draft: toDbDraft(draft) });
  if (error) return { ok: false, code: fromDbError(error) };
  if (typeof data !== "string") return { ok: false, code: "failed" };
  refresh();
  return { ok: true, data: { entryId: data } };
}

/** "Posto regjistrimin": the accountant's lines form, saved and posted in one step. */
export async function recordDraft(input: unknown): Promise<ActionResult<{ entryId: string }>> {
  const parsed = parseDraft(input);
  if (!parsed.ok) return { ok: false, code: parsed.code };
  return asUser((supabase) => record(supabase, parsed.data));
}

/** Saves a draft with its lines (the opening balances). */
export async function saveDraft(input: unknown): Promise<ActionResult<{ draftId: string }>> {
  const parsed = parseDraft(input);
  if (!parsed.ok) return { ok: false, code: parsed.code };
  return asUser((supabase) => persist(supabase, parsed.data));
}

/** "Ndrysho" on an AI draft: the plain form's answer replaces the draft's lines, and it waits for "Po". */
export async function savePlainDraft(input: unknown): Promise<ActionResult<{ draftId: string }>> {
  return fromPlain(input, persist);
}

/** "Regjistro" on the plain form (an expense, a sale, cash): saved and posted in one step. */
export async function recordPlainDraft(input: unknown): Promise<ActionResult<{ entryId: string }>> {
  return fromPlain(input, async (supabase, draft, plain) => {
    const recorded = await record(supabase, draft);
    // "Exempt" posts nothing; it is only remembered, so Muaji doesn't ask. If it isn't saved, Muaji asks.
    if (recorded.ok && plain.rentTax === "exempt") await postRentTax(supabase, recorded.data.entryId, "exempt");
    return recorded;
  });
}

/** The answer about the rent tax of a posted entry (#392). False when it isn't saved: the rent then waits on Muaji. */
async function postRentTax(supabase: Supabase, entryId: string, decision: RentDecision): Promise<boolean> {
  const { error } = await supabase.rpc("post_rent_tax", { p_entry_id: entryId, p_decision: decision });
  return !error;
}

/** The account and the rate of the tax held back from rent, on a date. "invalid" when the category isn't rent. */
async function loadRentTax(supabase: Supabase, companyId: string, categoryAccountId: string, date: string) {
  const [accounts, rates] = await Promise.all([
    supabase.from("accounts").select("id, code").eq("company_id", companyId).in("code", [RENT_ACCOUNT, RENT_TAX_ACCOUNT]),
    supabase.from("tax_rates").select("rate::text, valid_from, valid_to").eq("kind", "rent_withheld"),
  ]);
  if (accounts.error || rates.error) return "failed" as const;
  const idOf = (code: string) => accounts.data.find((a) => a.code === code)?.id as string | undefined;
  if (idOf(RENT_ACCOUNT) !== categoryAccountId) return "invalid" as const;
  const accountId = idOf(RENT_TAX_ACCOUNT);
  const rate = rentRateOn(rates.data as unknown as TaxRateRow[], date);
  return accountId && rate !== null ? { accountId, rate } : "KX003" as const;
}

/** A draft the AI read with its supplier's name on it: post_draft finds or adds that supplier when "Po" posts it. */
async function supplierIsRead(supabase: Supabase, plain: PlainDraftInput): Promise<boolean> {
  if (!plain.id) return false;
  const { data, error } = await supabase.from("entry_drafts").select("name:ai_fields->fields->>supplier_name")
    .eq("id", plain.id).eq("company_id", plain.companyId).eq("source", "ai").maybeSingle();
  return !error && !!(data as { name: string | null } | null)?.name?.trim();
}

/** The owner's plain form: category, amount, VAT, how it was paid. The lines are built here, from the company's data. */
async function fromPlain<T>(input: unknown, send: (supabase: Supabase, draft: DraftInput, plain: PlainDraftInput) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const parsed = parsePlainDraft(input);
  if (!parsed.ok) return { ok: false, code: parsed.code };
  const plain = parsed.data;

  return asUser<T>(async (supabase) => {
    const [category, posting, vat] = await Promise.all([
      supabase
        .from("categories")
        .select("id, direction, account_id")
        .eq("company_id", plain.companyId)
        .eq("id", plain.categoryId)
        .eq("is_active", true)
        .maybeSingle(),
      supabase.from("posting_accounts").select("purpose, account_id").eq("company_id", plain.companyId),
      loadVat(supabase, plain.entryDate),
    ]);
    if (category.error || posting.error || !vat) return { ok: false, code: "failed" };
    if (!category.data) return { ok: false, code: "invalid" };

    const accounts: PostingAccounts = {};
    for (const row of posting.data as { purpose: keyof PostingAccounts; account_id: string }[]) accounts[row.purpose] = row.account_id;

    const withhold = plain.rentTax === "withheld"
      ? await loadRentTax(supabase, plain.companyId, category.data.account_id as string, plain.entryDate) : undefined;
    if (typeof withhold === "string") return { ok: false, code: withhold };
    // The tax is declared under the landlord's name.
    if (withhold && !plain.partnerId) return { ok: false, code: "supplier" };

    const built = buildLines(
      {
        direction: category.data.direction as "in" | "out",
        amount: plain.amount,
        paidBy: plain.paidBy,
        categoryAccountId: category.data.account_id as string,
        vatCodeId: plain.vatCodeId,
        partnerId: plain.partnerId,
        description: plain.description,
        withhold,
      },
      accounts,
      vat,
    );
    if (!built.ok) return { ok: false, code: built.code };
    // Deducted VAT without a supplier can't be declared: the purchase book needs the NUI (#387).
    if (category.data.direction === "in" && !plain.partnerId && built.lines.some((l) => l.vatRole === "tax")
      && !(await supplierIsRead(supabase, plain))) {
      return { ok: false, code: "supplier" };
    }

    return send(supabase, {
      id: plain.id,
      companyId: plain.companyId,
      entryDate: plain.entryDate,
      description: plain.description,
      source: "manual",
      partnerId: plain.partnerId,
      categoryId: plain.categoryId,
      documentId: plain.documentId,
      lines: built.lines,
    }, plain);
  });
}

/**
 * Posts a saved draft. The one door into the books for the AI's "Po", the owner's "Regjistro" and the accountant's "Posto".
 * The database posts with source_id = the draft id, so a second click or a retry is KX010.
 */
export async function postDraft(input: unknown): Promise<ActionResult<{ entryId: string }>> {
  const parsed = parseDraftId(input);
  if (!parsed.ok) return { ok: false, code: parsed.code };

  return asUser(async (supabase) => {
    const { data, error } = await supabase.rpc("post_draft", { p_draft_id: parsed.data.draftId });
    if (error) return { ok: false, code: fromDbError(error) };
    if (typeof data !== "string") return { ok: false, code: "failed" };
    refresh();
    return { ok: true, data: { entryId: data } };
  });
}

/** A draft approve_drafts didn't post, with its code: KX014 not safe, KX006 not yours, KX004 a sealed month, "rejected"... */
export type NotPosted = { draftId: string; code: string };

/**
 * "Mirato të sigurtat" (#181): approve_drafts posts each "safe" draft in its own sub-transaction, so one
 * bad draft doesn't block the others, and returns only the ones it didn't post. It checks the role and
 * the group itself (an owner gets KX006 for every draft). KX010 means the draft isn't a draft any more:
 * posted already (a second click), or rejected meanwhile (the owner said "Jo"). Its status is read, so only
 * a posted one counts as done; a rejected one comes back as "rejected". Nothing is ever posted twice:
 * post_draft posts with source_id = the draft id.
 */
export async function approveDrafts(input: unknown): Promise<ActionResult<{ posted: number; notPosted: NotPosted[] }>> {
  const parsed = parseDraftIds(input);
  if (!parsed.ok) return { ok: false, code: parsed.code };

  return asUser(async (supabase) => {
    const { data, error } = await supabase.rpc("approve_drafts", { p_draft_ids: parsed.data.draftIds });
    if (error) return { ok: false, code: fromDbError(error) };
    const rows = (Array.isArray(data) ? data : []) as { draft_id: string; code: string }[];
    const done = rows.filter((row) => row.code === "KX010").map((row) => row.draft_id);
    let posted = new Set<string>();
    if (done.length) {
      const { data: statuses, error: readError } = await supabase.from("entry_drafts").select("id, status").in("id", done);
      // The posts are in; only the count is unknown. "failed" makes the page say so and read the list again.
      if (readError) throw new Error("draft status read failed");
      posted = new Set((statuses ?? []).filter((d) => d.status === "posted").map((d) => d.id as string));
    }
    const notPosted = rows
      .filter((row) => !posted.has(row.draft_id))
      .map((row) => ({ draftId: row.draft_id, code: row.code === "KX010" ? "rejected" : row.code }));
    refresh();
    return { ok: true, data: { posted: parsed.data.draftIds.length - notPosted.length, notPosted } };
  });
}

/** "Hiq": the draft stays, with status rejected, and never posts. */
export async function rejectDraft(input: unknown): Promise<ActionResult<null>> {
  const parsed = parseDraftId(input);
  if (!parsed.ok) return { ok: false, code: parsed.code };

  return asUser(async (supabase) => {
    const { error } = await supabase.rpc("reject_draft", { p_draft_id: parsed.data.draftId });
    if (error) return { ok: false, code: fromDbError(error) };
    refresh();
    return { ok: true, data: null };
  });
}

/**
 * Storno: a reversing entry for a posted entry, dated in an open month, with a required reason.
 * The database checks the role (KX006), the month (KX004, KX005) "reversed once" (KX010) that it isn't a reversal itself (KX029) and isn't a closing entry (KX030).
 */
export async function reverseEntry(input: unknown): Promise<ActionResult<{ entryId: string }>> {
  const parsed = parseReversal(input);
  if (!parsed.ok) return { ok: false, code: parsed.code };
  const { entryId, entryDate, reason } = parsed.data;

  return asUser(async (supabase) => {
    const { data, error } = await supabase.rpc("reverse_entry", { p_entry_id: entryId, p_entry_date: entryDate, p_reason: reason });
    if (error) return { ok: false, code: fromDbError(error) };
    if (typeof data !== "string") return { ok: false, code: "failed" };
    refresh();
    return { ok: true, data: { entryId: data } };
  });
}

// ---- Supplier bills paid later (#157, part C) ----

// The plain form's VAT choices for a purchase (PLAIN_VAT in components/ledger/plain-draft.ts).
// Pajisje and Automjete send the investment codes (post_invoice then books the rate's own purchase code).
const BILL_VAT_CODES = ["in_18", "in_8", "in_vat_free", "in_invest_18", "in_invest_8"];

/** Why "Paguaj" was refused, besides the ledger's codes: nothing is left to pay, or the date is before the bill. */
export type BillPayError = "notOpen" | "beforeIssue" | "tooMuch";
export type BillPayResult = ActionResult<{ entryId: string }, BillPayError | LedgerErrorCode>;
export type BalancePayResult = ActionResult<{ entryId: string }, "notOpen" | LedgerErrorCode>;

/** The vat_rates row that a plain VAT choice stands for on the date: { id, rate in hundredths of a percent }. */
async function billRate(supabase: Supabase, vatCodeId: string | null, date: string) {
  if (!vatCodeId) return { ok: true as const, rate: null };
  const { data: code, error } = await supabase.from("vat_codes").select("code, vat_rate_code").eq("id", vatCodeId).maybeSingle();
  if (error) throw error;
  if (!code || !BILL_VAT_CODES.includes(code.code)) return { ok: false as const };
  if (!code.vat_rate_code) return { ok: true as const, rate: null };
  const { data: rates, error: ratesError } = await supabase.from("vat_rates").select("id, code, rate, valid_from, valid_to").eq("code", code.vat_rate_code);
  if (ratesError) throw ratesError;
  const valid = (rates as (VatRateRow & { id: string })[])
    .filter((r) => r.valid_from <= date && (r.valid_to === null || r.valid_to >= date))
    .sort((a, b) => (a.valid_from < b.valid_from ? 1 : -1))[0];
  return valid ? { ok: true as const, rate: { id: valid.id, rate: toCents(String(valid.rate)) } } : { ok: false as const };
}

/**
 * "Ende s'e kam paguar": saves the supplier's bill as a purchase invoice with one line and posts it
 * with post_invoice (payable / expense / deductible VAT), so it shows as open until "Paguaj".
 * A retry finds the bill by supplier and number: a draft left by a lost answer gets this line instead, a posted one is KX010.
 * A bill refused for good (a sealed or a declared month) is removed, so no draft invoice blocks the month's close (#388).
 */
export async function saveUnpaidBill(input: unknown): Promise<ActionResult<{ invoiceId: string; entryId: string; rentTaxOpen?: true }>> {
  const parsed = parseUnpaidBill(input);
  if (!parsed.ok) return { ok: false, code: parsed.code };
  const bill = parsed.data;

  return asUser(async (supabase) => {
    const [category, company, vat] = await Promise.all([
      supabase.from("categories").select("account_id").eq("company_id", bill.companyId).eq("id", bill.categoryId)
        .eq("direction", "in").eq("is_active", true).maybeSingle(),
      supabase.from("companies").select("vat_registered").eq("id", bill.companyId).maybeSingle(),
      billRate(supabase, bill.vatCodeId, bill.issueDate),
    ]);
    if (category.error || company.error) return { ok: false, code: "failed" };
    if (!category.data || !company.data) return { ok: false, code: "invalid" };
    // A company that isn't VAT-registered deducts no VAT.
    if (!vat.ok || (vat.rate && !company.data.vat_registered)) return { ok: false, code: "vat" };
    // The total with VAT, split as post_invoice will post it. A total no net can give is refused, never changed.
    const totals = splitGross(toCents(bill.gross), vat.rate?.rate ?? null);
    if (!totals.exact) return { ok: false, code: "vat" };

    const header = { company_id: bill.companyId, kind: "purchase", partner_id: bill.partnerId, number: bill.number, issue_date: bill.issueDate,
      ...(bill.documentId ? { document_id: bill.documentId } : {}) };
    const inserted = await supabase.from("invoices").insert(header).select("id").single();
    let invoiceId = inserted.data?.id as string | undefined;
    if (inserted.error) {
      if (inserted.error.code !== "23505") return { ok: false, code: fromDbError(inserted.error) };
      const found = await supabase.from("invoices").select("id, status").eq("company_id", bill.companyId).eq("kind", "purchase")
        .eq("partner_id", bill.partnerId).eq("number", bill.number).maybeSingle();
      if (found.error || !found.data) return { ok: false, code: "failed" };
      if (found.data.status === "posted") return { ok: false, code: "KX010" };
      invoiceId = found.data.id;
      const dated = await supabase.from("invoices").update({ issue_date: bill.issueDate, ...(bill.documentId ? { document_id: bill.documentId } : {}) }).eq("id", invoiceId);
      const cleared = await supabase.from("invoice_lines").delete().eq("invoice_id", invoiceId);
      if (dated.error || cleared.error) return { ok: false, code: fromDbError(dated.error ?? cleared.error) };
    }
    if (!invoiceId) return { ok: false, code: "failed" };

    // post_invoice recomputes the net and VAT from the quantity, the price and the rate; they are saved for the draft.
    const line = await supabase.from("invoice_lines").insert({
      company_id: bill.companyId, invoice_id: invoiceId, line_no: 1, description: bill.description,
      quantity: "1", unit_price: fromCents(totals.net), vat_rate_id: vat.rate?.id ?? null, account_id: category.data.account_id,
      net: fromCents(totals.net), vat: fromCents(totals.vat),
    });
    if (line.error) return { ok: false, code: fromDbError(line.error) };

    const { data, error } = await supabase.rpc("post_invoice", { p_invoice_id: invoiceId });
    if (error) {
      const code = fromDbError(error);
      // The lines go with it. If this fails too, Muaji lists the draft with "Hiqe".
      if (isFinalRefusal(code)) await supabase.from("invoices").delete().eq("id", invoiceId).eq("status", "draft");
      return { ok: false, code };
    }
    if (typeof data !== "string") return { ok: false, code: "failed" };
    // The bill is posted. When the answer about its rent tax isn't saved (#392), the form says so and Muaji asks again.
    const answered = !bill.rentTax || await postRentTax(supabase, data, bill.rentTax);
    refresh();
    return { ok: true, data: { invoiceId, entryId: data, ...(answered ? {} : { rentTaxOpen: true as const }) } };
  });
}

/**
 * "Paguaj": pays the amount the user confirmed, up to the current open supplier bill balance.
 * The database also validates that amount atomically and refuses duplicate request IDs.
 */
export async function payBill(input: unknown): Promise<BillPayResult> {
  const parsed = parseBillPayment(input);
  if (!parsed.ok) return { ok: false, code: parsed.code };
  const pay = parsed.data;

  return asUser<{ entryId: string }, BillPayError>(async (supabase) => {
    const open = await supabase.from("invoice_open_amounts").select("amount_open::text, issue_date").eq("company_id", pay.companyId)
      .eq("invoice_id", pay.invoiceId).eq("kind", "purchase").maybeSingle();
    if (open.error) return { ok: false, code: "failed" };
    if (!open.data) return { ok: false, code: "invalid" };
    if (toCents(open.data.amount_open) <= BigInt(0)) return { ok: false, code: "notOpen" };
    if (toCents(pay.amount) > toCents(open.data.amount_open)) return { ok: false, code: "tooMuch" };
    if (pay.paidOn < open.data.issue_date) return { ok: false, code: "beforeIssue" };
    const { data, error } = await supabase.rpc("record_payment", {
      p_invoice_id: pay.invoiceId, p_amount: pay.amount, p_paid_on: pay.paidOn, p_method: pay.method, p_request_id: pay.requestId,
    });
    if (error) {
      const code = fromDbError(error);
      if (code !== "KX007") return { ok: false, code };
      // record_payment refuses an amount above what is open (paid meanwhile) and a date before the bill.
      return { ok: false, code: pay.paidOn < open.data.issue_date ? "beforeIssue" : "notOpen" };
    }
    if (typeof data !== "string") return { ok: false, code: "failed" };
    refresh();
    return { ok: true, data: { entryId: data } };
  });
}

/**
 * "Paguaj" for what a supplier is owed that no open invoice covers (#214): a bill approved with "Po", or with
 * partnerId null the "Pa furnitor" amount. Pays the amount the owner saw and confirmed, never more, through
 * pay_supplier_balance, which refuses more than is owed now (KX007, read as notOpen: paid or lowered meanwhile).
 */
export async function paySupplierBalance(input: unknown): Promise<BalancePayResult> {
  const parsed = parseBalancePayment(input);
  if (!parsed.ok) return { ok: false, code: parsed.code };
  const pay = parsed.data;

  return asUser<{ entryId: string }, "notOpen">(async (supabase) => {
    const { data, error } = await supabase.rpc("pay_supplier_balance", {
      p_company_id: pay.companyId, p_partner_id: pay.partnerId, p_amount: pay.amount, p_paid_on: pay.paidOn,
      p_method: pay.method, p_request_id: pay.requestId,
    });
    if (error) {
      const code = fromDbError(error);
      return { ok: false, code: code === "KX007" ? "notOpen" : code };
    }
    if (typeof data !== "string") return { ok: false, code: "failed" };
    refresh();
    return { ok: true, data: { entryId: data } };
  });
}
