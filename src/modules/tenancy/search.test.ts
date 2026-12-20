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
