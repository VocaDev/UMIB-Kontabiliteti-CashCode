// Reads for the import pages, as the signed-in user (see store.ts).
import { createClient } from "../../lib/supabase/server";
import { store } from "./store";

/** The company's bank accounts for "Importo ekstraktin", or null when nobody is signed in. */
export async function getBankAccounts(companyId: string) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user ? store.bankAccounts(data.user.id, companyId) : null;
}
