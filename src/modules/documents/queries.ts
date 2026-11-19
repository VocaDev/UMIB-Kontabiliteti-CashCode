// Reads for the Dokumentet page, as the signed-in user (see store.ts).
import { createClient } from "../../lib/supabase/server";
import { store } from "./store";
import type { DocumentsPage } from "./types";

/** The page's data, or null when nobody is signed in. */
export async function getDocumentsPage(companyId: string): Promise<DocumentsPage | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id;
  if (!userId) return null;
  const [documents, questions, role] = await Promise.all([
    store.listDocuments(userId, companyId),
    store.listQuestions(userId, companyId),
    store.role(userId, companyId),
  ]);
  // post_draft is for admins and accountants; an owner sees the questions but not "Po".
  return { documents, questions, canPost: role === "admin" || role === "accountant" };
}
