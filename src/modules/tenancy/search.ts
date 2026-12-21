import type { Mode } from "../../components/shell/nav-config";
import type { CompanyContext } from "./queries";

import { group, searchTerm } from "../../components/shell/search-results";

type Context = CompanyContext & { memberships: Pick<CompanyContext, "company" | "role">[] };

export async function searchBooks({ db, company, memberships, role }: Context, mode: Mode, raw: string, lang: "sq" | "en") {
  const term = searchTerm(raw);
  if (!term || mode === "admin") return [];
  const pattern = "%" + term + "%";
  const books = role !== "owner" && mode !== "owner";
  const [partners, invoices, accounts] = await Promise.all([
    books ? db.from("partners").select("id,name,nui").eq("company_id", company.id)
      .or(`name.ilike.${pattern},nui.ilike.${pattern}`).order("name").order("id").limit(8) : null,
    db.from("invoices").select("id,number").eq("company_id", company.id).eq("status", "posted")
      .ilike("number", pattern).order("number").order("id").limit(8),
    books ? db.from("accounts").select("code,name_sq,name_en").eq("company_id", company.id)
      .or(`code.ilike.${pattern},name_sq.ilike.${pattern},name_en.ilike.${pattern}`).order("code").limit(8) : null,
  ]);
  if (partners?.error || invoices.error || accounts?.error) throw new Error("Search failed");
  const clients = mode === "firm" ? memberships.filter((m) => m.role !== "owner"
    && [m.company.name, m.company.nui].some((v) => v?.toLowerCase().includes(term.toLowerCase()))) : [];
  return [
    group("clients", clients.map(({ company: c }) => ({ label: [c.name, c.nui].filter(Boolean).join(" · "),
      clientId: c.id, href: "/journal" }))),
    group("partners", (partners?.data ?? []).map((p) => ({ label: [p.name, p.nui].filter(Boolean).join(" · "),
      href: "/partners?partner=" + p.id }))),
    group("invoices", invoices.data.map((i) => ({ label: i.number, href: "/invoices?invoice=" + i.id }))),
    group("accounts", (accounts?.data ?? []).map((a) => ({ label: a.code + " · " + (lang === "en" && a.name_en ? a.name_en : a.name_sq),
      href: "/chart-of-accounts#account-" + encodeURIComponent(a.code) }))),
  ].filter(({ hits }) => hits.length);
}
