"use server";

import { readLang, readMode } from "../../components/shell/server";
import { resolveCompany } from "./queries";
import { searchTerm } from "../../components/shell/search-results";
import { searchBooks } from "./search";

export async function searchCompany(query: string) {
  if (!searchTerm(query)) return [];
  const [mode, lang] = await Promise.all([readMode(), readLang()]);
  if (mode === "admin") return [];
  const context = await resolveCompany();
  return context.status === "ready" ? searchBooks(context, mode, query, lang) : [];
}
