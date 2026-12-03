import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import type { CompanyContext } from "../tenancy/queries";
import { getPlainFormData } from "./queries";

it("reads the plain form's data for the user's company, with open and sealed months", async () => {
  const company = { id: "company", name: "Company", nui: null, color: null, vat_registered: true };
  const seen: Record<string, URLSearchParams> = {};
  const db = createClient("https://test.kontix.invalid", "test-key", {
    global: { fetch: async (url) => {
      const u = new URL(String(url));
      const table = u.pathname.split("/").pop()!;
      seen[table] = u.searchParams;
      const rows: Record<string, unknown[]> = {
        categories: [{ id: "cat", direction: "in", label_sq: "Qiraja", label_en: "Rent", default_vat_code_id: "v18" }],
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
    posting: { today: "2026-11-24", openMonths: ["2026-11", "2026-12"], sealedMonths: [{ month: "2026-10", sealedBy: "" }] },
  });
  expect(seen.categories.get("company_id")).toBe("eq.company");
  expect(seen.categories.get("is_active")).toBe("eq.true");
  expect(seen.categories.get("direction")).toBe("in.(in)");
  expect(seen.partners.get("company_id")).toBe("eq.company");
  expect(seen.periods.get("company_id")).toBe("eq.company");
});
