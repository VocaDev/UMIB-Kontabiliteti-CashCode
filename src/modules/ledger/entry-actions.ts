"use server";

// The accountant's "Verifiko tani" and "Regjistrim i ri". Client components import
// this file directly: the index of this module also holds the queries, which are server only.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { LedgerErrorCode } from "./errors";
import { parseEntryForm } from "./manual-entry";
import { postManualEntry, verifyBooks } from "./post";

export type PostState = { code?: LedgerErrorCode };
export type VerifyState = { checked?: boolean; brokenAt?: number | null; code?: LedgerErrorCode };

/** "Verifiko tani": the database rebuilds every hash of the company's chain and compares. */
export async function verifyNow(_previous: VerifyState, form: FormData): Promise<VerifyState> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { code: "signedOut" };
  const companyId = String(form.get("companyId") ?? "");
  const result = await verifyBooks(supabase, companyId);
  return result.ok ? { checked: true, brokenAt: result.brokenAt } : { code: result.code };
}

// Every page that shows the books.
const BOOK_PAGES = ["/journal", "/chart-of-accounts", "/reports", "/verification"];

/** The "new entry" form: the five steps of notes/architecture.md, section 5. */
export async function postEntry(_previous: PostState, form: FormData): Promise<PostState> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { code: "signedOut" };

  const parsed = parseEntryForm(form);
  if (!parsed.ok) return { code: parsed.code };

  const result = await postManualEntry(supabase, parsed.data);
  if (!result.ok) return { code: result.code };

  BOOK_PAGES.forEach((path) => revalidatePath(path));
  redirect("/journal");
}
