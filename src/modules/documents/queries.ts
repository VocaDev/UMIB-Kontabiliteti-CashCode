// Reads for the Dokumentet page, as the signed-in user, for the company of resolveCompany().
import type { CompanyContext } from "../tenancy/queries";
import { store } from "./store";
import type { DocumentsPage } from "./types";

export async function getDocumentsPage({ company, role }: Pick<CompanyContext, "company" | "role">): Promise<DocumentsPage> {
  const [documents, questions] = await Promise.all([store.listDocuments(company.id), store.listQuestions(company.id)]);
  // post_draft takes the owner too, for what the AI read (#214). The CEO's screens don't use this: they only list.
  return { documents, questions, canPost: role === "admin" || role === "accountant" || role === "owner" };
}
