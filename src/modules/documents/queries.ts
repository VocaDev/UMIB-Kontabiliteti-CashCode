// Reads for the Dokumentet page, as the signed-in user, for the company of resolveCompany().
import type { CompanyContext } from "../tenancy/queries";
import { store } from "./store";
import type { DocumentsPage } from "./types";

export async function getDocumentsPage({ company, role }: Pick<CompanyContext, "company" | "role">): Promise<DocumentsPage> {
  const [documents, questions] = await Promise.all([store.listDocuments(company.id), store.listQuestions(company.id)]);
  // post_draft is for admins and accountants; an owner sees the questions but not "Po".
  return { documents, questions, canPost: role === "admin" || role === "accountant" };
}

/** The number of AI drafts waiting for an answer, for the Dokumentet badge in the menu. */
export async function countWaitingDrafts({ company }: Pick<CompanyContext, "company">): Promise<number> {
  return store.countQuestions(company.id);
}
