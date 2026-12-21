"use server";

// "Add a bank account" (#155): a new company has none, so a bank statement has nowhere to go.
// The admin or accountant adds one; the write goes through RLS as that user, never with a service key.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { revalidatePath } from "next/cache";
import { resolveCompany } from "../tenancy/queries";
import { parseBankAccount, type BankAccountInputError } from "./schema";

export type AddBankAccountResult = { ok: true } | {
  ok: false;
  code: BankAccountInputError | "signedOut" | "unauthorized" | "accountTaken" | "failed";
};

export async function addBankAccount(companyId: string, form: FormData): Promise<AddBankAccountResult> {
  try {
    const context = await resolveCompany();
    if (context.status === "signedOut") return { ok: false, code: "signedOut" };
    if (context.status !== "ready" || context.company.id !== companyId || context.role === "owner") {
      return { ok: false, code: "unauthorized" };
    }
    const parsed = parseBankAccount(form);
    if (!parsed.ok) return parsed;
    const { bankName, iban, accountId } = parsed.data;

    // A bank account books to an active asset account of this company (the foreign key checks only the company).
    const { data: account, error: readError } = await context.db.from("accounts").select("id")
      .eq("company_id", context.company.id).eq("id", accountId)
      .eq("type", "asset").eq("is_active", true).eq("is_postable", true).maybeSingle();
    if (readError) return { ok: false, code: "failed" };
    if (!account) return { ok: false, code: "account" };

    const { error } = await context.db.from("bank_accounts")
      .insert({ company_id: context.company.id, account_id: accountId, bank_name: bankName, iban })
      .select("id").single();
    if (error?.code === "23505") return { ok: false, code: "accountTaken" };
    if (error?.code === "42501") return { ok: false, code: "unauthorized" };
    if (error?.code === "23503") return { ok: false, code: "account" };
    if (error) return { ok: false, code: "failed" };

    for (const path of ["/business-bank", "/business-bank/import", "/bank", "/bank/import"]) revalidatePath(path);
    return { ok: true };
  } catch {
    return { ok: false, code: "failed" };
  }
}
