"use server";

// The server side every form calls to save, post and reject a draft (#116).
// The five steps of notes/architecture.md, section 5: get the user, check the input, call the database
// as that user, return { ok } or { ok: false, code }, refresh the pages.
// The database is the check that counts: posting goes only through post_draft (and so ledger_post_entry).
// This file is the one place that names the functions of #108; see "Contract with #108" in the PR.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { createClient } from "../../lib/supabase/server";
import { buildLines, checkVat, resolveVat, type PostingAccounts, type VatCodeRow, type VatRateRow } from "./build-lines";
import { fromDbError, type ActionResult } from "./errors";
import { parseDraft, parseDraftId, parsePlainDraft, parseReversal, toDbDraft, type DraftInput } from "./schema";

type Supabase = Awaited<ReturnType<typeof createClient>>;

// The pages that show the books. A posted draft changes the journal, the balances and the inbox (a hand-written sale shows on Shitjet).
const PAGES = ["/journal", "/expenses", "/sales", "/business-documents", "/business-summary", "/business-bank", "/business-reports", "/month"];
const refresh = () => PAGES.forEach((p) => revalidatePath(p));

async function asUser<T>(work: (supabase: Supabase) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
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

async function persist(supabase: Supabase, draft: DraftInput): Promise<ActionResult<{ draftId: string }>> {
  if (draft.lines.some((l) => l.vatCodeId)) {
    const vat = await loadVat(supabase, draft.entryDate);
    if (!vat) return { ok: false, code: "failed" };
    if (!checkVat(draft.lines, vat)) return { ok: false, code: "vat" };
  }
  const { data, error } = await supabase.rpc("save_draft", { p_draft: toDbDraft(draft) });
  if (error) return { ok: false, code: fromDbError(error) };
  if (typeof data !== "string") return { ok: false, code: "failed" };
  refresh();
  return { ok: true, data: { draftId: data } };
}

/** Saves a draft with its lines (the accountant's form, "Ndrysho", the opening balances). */
export async function saveDraft(input: unknown): Promise<ActionResult<{ draftId: string }>> {
  const parsed = parseDraft(input);
  if (!parsed.ok) return { ok: false, code: parsed.code };
  return asUser((supabase) => persist(supabase, parsed.data));
}

/** The owner's plain form: category, amount, VAT, how it was paid. The lines are built here, from the company's data. */
export async function savePlainDraft(input: unknown): Promise<ActionResult<{ draftId: string }>> {
  const parsed = parsePlainDraft(input);
  if (!parsed.ok) return { ok: false, code: parsed.code };
  const plain = parsed.data;

  return asUser(async (supabase) => {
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

    const built = buildLines(
      {
        direction: category.data.direction as "in" | "out",
        amount: plain.amount,
        paidBy: plain.paidBy,
        categoryAccountId: category.data.account_id as string,
        vatCodeId: plain.vatCodeId,
        partnerId: plain.partnerId,
        description: plain.description,
      },
      accounts,
      vat,
    );
    if (!built.ok) return { ok: false, code: built.code };

    return persist(supabase, {
      id: plain.id,
      companyId: plain.companyId,
      entryDate: plain.entryDate,
      description: plain.description,
      source: "manual",
      partnerId: plain.partnerId,
      categoryId: plain.categoryId,
      documentId: plain.documentId,
      lines: built.lines,
    });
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
 * The database checks the role (KX006), the month (KX004, KX005) and "reversed once" (KX010).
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
