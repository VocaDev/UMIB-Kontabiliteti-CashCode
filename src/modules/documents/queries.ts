// Reads for the Dokumentet page, as the signed-in user (see store.ts).
import { createClient } from "../../lib/supabase/server";
import { store } from "./store";

/** The page's data, or null when nobody is signed in. */
export async function getDocumentsPage(companyId: string) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id;
  if (!userId) return null;
  const [documents, questions, posting] = await Promise.all([
    store.listDocuments(userId, companyId),
    store.listQuestions(userId, companyId),
    store.postingContext(userId, companyId),
  ]);
  return { documents, questions, posting };
}
