"use server";

import { createClient } from "@/lib/supabase/server";
import type { LedgerErrorCode } from "./errors";
import { verifyBooks } from "./post";

export type VerifyState = { checked?: boolean; brokenAt?: number | null; code?: LedgerErrorCode };

/** "Verifiko tani": the database rebuilds every hash of the company's chain and compares. */
export async function verifyNow(_previous: VerifyState, form: FormData): Promise<VerifyState> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { code: "auth" };
  const companyId = String(form.get("companyId") ?? "");
  const result = await verifyBooks(supabase, companyId);
  return result.ok ? { checked: true, brokenAt: result.brokenAt } : { code: result.code };
}
