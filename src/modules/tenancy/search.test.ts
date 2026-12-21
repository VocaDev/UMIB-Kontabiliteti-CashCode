import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import { group, searchTerm } from "../../components/shell/search-results";
import { searchBooks } from "./search";

it("allows invoice numbers but rejects filter syntax and wildcards", () => {
  expect(searchTerm(" SH-2026/12 ")).toBe("SH-2026/12");
  for (const term of ["", " ", "%", "a*b", "a_b", "x,company_id.eq.other", "a".repeat(81), null]) {
    expect(searchTerm(term)).toBe("");
  }
});

it("caps each group at eight", () => {
  const hits = Array.from({ length: 10 }, (_, i) => ({ href: "/" + i, label: String(i) }));
  expect(group("pages", hits).hits).toEqual(hits.slice(0, 8));
});

it("scopes all queries to the open company and only lists the accountant's own clients", async () => {
  const company = { id: "a", name: "Furra A", nui: null, color: null, vat_registered: true };
  const calls: URL[] = [];
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch: async (url) => {
    const request = new URL(String(url));
    calls.push(request);
    const partners = [{ company_id: "a", name: "Furra A" }, { company_id: "b", name: "Furra B" }];
    return Response.json(request.pathname.endsWith("/partners") ?
      partners.filter((p) => request.searchParams.get("company_id") === "eq." + p.company_id) : []);
  } } });
  const context = { db, company, role: "accountant" as const, memberships: [
    { company, role: "accountant" as const }, { company: { ...company, id: "b", name: "Furra B" }, role: "owner" as const },
  ] };
  const groups = await searchBooks(context, "firm", "Furra", "sq");
  expect(groups.map((g) => [g.kind, g.hits.map((h) => h.label)])).toEqual([
    ["clients", ["Furra A"]], ["partners", ["Furra A"]],
  ]);
  expect(calls).toHaveLength(3);
  for (const { searchParams } of calls) {
    expect(searchParams.get("company_id")).toBe("eq.a");
    expect(searchParams.get("limit")).toBe("8");
  }
  expect(calls[0].searchParams.get("or")).toContain("nui.ilike.%Furra%");
  expect(await searchBooks(context, "admin", "Furra", "sq")).toEqual([]);
  expect(calls).toHaveLength(3);
});

it("builds book queries and maps partner, invoice, and account results", async () => {
  const requests: URL[] = [];
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch: async (input) => {
    const request = new URL(String(input));
    requests.push(request);
    const rows: Record<string, unknown[]> = {
      "/rest/v1/partners": [{ id: "partner-1", name: "Bleta 123", nui: "81000123" }],
      "/rest/v1/invoices": [{ id: "invoice-1", number: "SH-123/2026" }],
      "/rest/v1/accounts": [{ code: "1230", name_sq: "Banka 123", name_en: "Bank 123" }],
    };
    const result = rows[request.pathname];
    if (!result) throw new Error("Unexpected search request: " + request.pathname);
    return Response.json(result);
  } } });
  const context = {
    db,
    company: { id: "company-1", name: "Company", nui: null, color: null, vat_registered: true },
    role: "accountant" as const,
    memberships: [],
  };

  const groups = await searchBooks(context, "firm", " 123 ", "en");

  expect(requests.map((request) => ({
    path: request.pathname,
    select: request.searchParams.get("select"),
    company: request.searchParams.get("company_id"),
    or: request.searchParams.get("or"),
    status: request.searchParams.get("status"),
    number: request.searchParams.get("number"),
    order: request.searchParams.get("order"),
    limit: request.searchParams.get("limit"),
  })).sort((a, b) => a.path.localeCompare(b.path))).toEqual([
    {
      path: "/rest/v1/accounts",
      select: "code,name_sq,name_en",
      company: "eq.company-1",
      or: "(code.ilike.%123%,name_sq.ilike.%123%,name_en.ilike.%123%)",
      status: null,
      number: null,
      order: "code.asc",
      limit: "8",
    },
    {
      path: "/rest/v1/invoices",
      select: "id,number",
      company: "eq.company-1",
      or: null,
      status: "eq.posted",
      number: "ilike.%123%",
      order: "number.asc,id.asc",
      limit: "8",
    },
    {
      path: "/rest/v1/partners",
      select: "id,name,nui",
      company: "eq.company-1",
      or: "(name.ilike.%123%,nui.ilike.%123%)",
      status: null,
      number: null,
      order: "name.asc,id.asc",
      limit: "8",
    },
  ]);
  expect(groups).toEqual([
    { kind: "partners", hits: [{ label: "Bleta 123 · 81000123", href: "/partners?partner=partner-1" }] },
    { kind: "invoices", hits: [{ label: "SH-123/2026", href: "/invoices?invoice=invoice-1" }] },
    { kind: "accounts", hits: [{ label: "1230 · Bank 123", href: "/chart-of-accounts#account-1230" }] },
  ]);
});
