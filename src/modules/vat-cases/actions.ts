"use server";

// The actions of the VAT special cases (#217): show a case's entry, then post it. Both get the user, check the
// input and call the database as that user: vat_case_preview builds the entry and posts nothing, post_vat_case
// posts the same entry through ledger_post_entry. An unexpected error becomes "failed", so the screen always
// shows a message.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { revalidatePath } from "next/cache";
import { createClient } from "../../lib/supabase/server";
import type { ActionResult } from "../ledger";
import type { CaseCode, CaseKind } from "./cases";
import { fromCaseError, type VatCaseErrorCode } from "./errors";
import { parseVatCase, parseVatCasePost, type VatCaseInput } from "./schema";

const PAGE = "/vat-special-cases";

type Result<T> = ActionResult<T, VatCaseErrorCode>;
type Db = Awaited<ReturnType<typeof createClient>>;

export type CaseLine = {
  accountId: string; code: string; nameSq: string; nameEn: string; debit: string; credit: string;
  vatRole: "base" | "tax" | null;
};
/** The entry a case makes, as the database built it: what the screen shows before posting. */
export type CasePreview = {
  kind: CaseKind; vatCode: CaseCode; atkBox: string; rate: string; base: string; vat: string; entryDate: string;
  description: string; lines: CaseLine[];
};
type RawPreview = {
  kind: CaseKind; vat_code: CaseCode; atk_box: string; rate: string; base: string; vat: string; entry_date: string;
  description: string;
  lines: { account_id: string; code: string; name_sq: string; name_en: string | null; debit: string; credit: string;
    vat_role: "base" | "tax" | null }[];
};

async function asUser<T>(work: (db: Db) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    const db = await createClient();
    const { data } = await db.auth.getUser();
    if (!data.user) return { ok: false, code: "signedOut" };
    return await work(db);
  } catch (error) {
    console.error("vat case action failed", error);
    return { ok: false, code: "failed" };
  }
}

const args = (c: VatCaseInput) => ({
  p_company_id: c.companyId, p_vat_code: c.vatCode, p_entry_date: c.entryDate, p_document_no: c.documentNo,
  p_partner_name: c.partnerName, p_partner_nui: c.partnerNui, p_reason: c.reason, p_amount: c.amount,
  p_account_id: c.accountId, p_counter_account_id: c.counterAccountId, p_vat_paid_from_id: c.vatPaidFromId,
});

/** The entry the case would post, with each account's name. Nothing is written. */
export async function previewVatCase(input: unknown): Promise<Result<CasePreview>> {
  return asUser(async (db) => {
    const parsed = parseVatCase(input);
    if (!parsed.ok) return parsed;
    const { data, error } = await db.rpc("vat_case_preview", args(parsed.data));
    if (error || !data) return { ok: false, code: fromCaseError(error) };
    const p = data as RawPreview;
    return { ok: true, data: {
      kind: p.kind, vatCode: p.vat_code, atkBox: p.atk_box, rate: p.rate, base: p.base, vat: p.vat,
      entryDate: p.entry_date, description: p.description,
      lines: p.lines.map((l) => ({
        accountId: l.account_id, code: l.code, nameSq: l.name_sq, nameEn: l.name_en ?? l.name_sq,
        debit: l.debit, credit: l.credit, vatRole: l.vat_role,
      })),
    } };
  });
}

/** Posts the case once: the request id makes a second click or a retry post nothing (alreadyPosted). */
export async function postVatCase(input: unknown): Promise<Result<{ entryId: string }>> {
  return asUser(async (db) => {
    const parsed = parseVatCasePost(input);
    if (!parsed.ok) return parsed;
    const { data, error } = await db.rpc("post_vat_case", { ...args(parsed.data), p_request_id: parsed.data.requestId });
    if (error || typeof data !== "string") return { ok: false, code: fromCaseError(error) };
    revalidatePath(PAGE);
    return { ok: true, data: { entryId: data } };
  });
}
