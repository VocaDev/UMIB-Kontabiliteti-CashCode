// Reads for the Dokumentet page. With the database store they run as the signed-in user,
// so RLS filters every row.
import { store } from "./store";

export async function getDocumentsPage(companyId: string) {
  const [documents, drafts, posting] = await Promise.all([
    store.listDocuments(companyId),
    store.listOpenDrafts(companyId),
    store.postingContext(companyId),
  ]);
  return { documents, drafts, posting };
}
