import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import type { CompanyContext } from "../tenancy/queries";
import { getPlainFormData, getUnbilledPayables } from "./queries";

it("reads the plain form's data for the user's company, with open and sealed months", async () => {
  const company = { id: "company", name: "Company", nui: null, color: null, vat_registered: true };
  const seen: Record<string, URLSearchParams> = {};
  const db = createClient("https://test.kontix.invalid", "test-key", {
    global: { fetch: async (url) => {
      const u = new URL(String(url));
      const table = u.pathname.split("/").pop()!;
      seen[table] = u.searchParams;
      const rows: Record<string, unknown[]> = {
        categories: [{ id: "cat", direction: "in", label_sq: "Qiraja", label_en: "Rent", default_vat_code_id: "v18", account_id: "a6020" }],
        accounts: [{ id: "a6020" }],
        tax_rates: [{ rate: "9.000", valid_from: "2015-09-01", valid_to: null }],
        vat_codes: [{ id: "v18", code: "in_18", vat_rate_code: "standard" }, { id: "vfree", code: "in_vat_free", vat_rate_code: null }],
        // The 16% of before 2015 has ended; the form takes the rate valid today.
        vat_rates: [
          { code: "standard", rate: 16, valid_from: "2010-01-01", valid_to: "2015-08-31" },
          { code: "standard", rate: 18, valid_from: "2015-09-01", valid_to: null },
        ],
        partners: [{ id: "p1", name: "KEDS" }],
        periods: [
          { year: 2026, month: 10, status: "sealed" },
          { year: 2026, month: 11, status: "open" },
          { year: 2026, month: 12, status: "open" },
        ],
      };
      return Response.json(rows[table]);
    } },
  });
  const context = { db, company, role: "admin" } as unknown as CompanyContext;

  expect(await getPlainFormData(context, ["in"], "2026-11-24")).toEqual({
    companyId: "company",
    categories: [{ id: "cat", direction: "in", labelSq: "Qiraja", labelEn: "Rent", defaultVatCodeId: "v18" }],
    vatCodes: [{ id: "v18", code: "in_18", rate: "18" }, { id: "vfree", code: "in_vat_free", rate: null }],
    partners: [{ id: "p1", name: "KEDS" }],
    vatRegistered: true,
    rent: { rate: "9.00", categoryIds: ["cat"] },
    posting: { today: "2026-11-24", openMonths: ["2026-11", "2026-12"], sealedMonths: [{ month: "2026-10", sealedBy: "" }] },
  });
  expect(seen.accounts.get("company_id")).toBe("eq.company");
  expect(seen.accounts.get("code")).toBe("eq.6020");
  expect(seen.categories.get("company_id")).toBe("eq.company");
  expect(seen.categories.get("is_active")).toBe("eq.true");
  expect(seen.categories.get("direction")).toBe("in.(in)");
  expect(seen.partners.get("company_id")).toBe("eq.company");
  expect(seen.periods.get("company_id")).toBe("eq.company");
});

it("reads what each supplier is owed without an open invoice, largest first and \"Pa furnitor\" last (#214)", async () => {
  const company = { id: "company", name: "Company", nui: null, color: null, vat_registered: true };
  const seen: { url: URL; body: string | null }[] = [];
  let answer: Response | null = null;
  const db = createClient("https://test.kontix.invalid", "test-key", {
    global: { fetch: async (url, init) => {
      const u = new URL(String(url));
      seen.push({ url: u, body: typeof init?.body === "string" ? init.body : null });
      if (answer) return answer;
      if (u.pathname.endsWith("/rpc/supplier_unbilled_balances")) {
        return Response.json([
          { partner_id: null, amount: "70.00" }, { partner_id: "p2", amount: "50.00" },
          { partner_id: "p1", amount: "118.00" }, { partner_id: "p3", amount: "50.00" },
        ]);
      }
      return Response.json([{ id: "p1", name: "Mulliri Drini" }, { id: "p2", name: "Hotel Bjeshka" }, { id: "p3", name: "Agro Fruti" }]);
    } },
  });
  const context = { db, company, role: "admin" } as unknown as CompanyContext;

  expect(await getUnbilledPayables(context)).toEqual([
    { partnerId: "p1", partnerName: "Mulliri Drini", amount: "118.00" },
    { partnerId: "p3", partnerName: "Agro Fruti", amount: "50.00" },
    { partnerId: "p2", partnerName: "Hotel Bjeshka", amount: "50.00" },
    { partnerId: null, partnerName: null, amount: "70.00" },
  ]);
  // The amounts as text (never a float), for this company; the names only of the suppliers listed, in this company.
  expect(seen[0].url.searchParams.get("select")).toBe("partner_id,amount::text");
  expect(JSON.parse(seen[0].body!)).toEqual({ p_company_id: "company" });
  expect(seen[1].url.pathname.endsWith("/partners")).toBe(true);
  expect(seen[1].url.searchParams.get("company_id")).toBe("eq.company");
  expect(seen[1].url.searchParams.get("id")).toBe("in.(p2,p1,p3)");

  // Before the migration is on the database the section is hidden (null); any other error is a real failure.
  answer = Response.json({ code: "PGRST202", message: "not found" }, { status: 404 });
  expect(await getUnbilledPayables(context)).toBeNull();
  answer = Response.json({ code: "42501", message: "denied" }, { status: 403 });
  await expect(getUnbilledPayables(context)).rejects.toMatchObject({ code: "42501" });
});
