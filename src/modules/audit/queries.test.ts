import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import { getVerification } from "./queries";
import type { CompanyContext } from "../tenancy/queries";

it.each([
  { response: null, http: 200, status: "valid" },
  { response: null, http: 200, status: "empty" },
  { response: 4, http: 200, status: "broken", seq: "4" },
  { response: { message: "unavailable" }, http: 400, status: "error" },
])("renders $status from the database verification result", async ({ response, http, status, seq }) => {
  const requests: URL[] = [];
  const db = createClient("https://test.kontix.invalid", "test-key", {
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        requests.push(url);
        if (url.pathname.endsWith("/verify_chain")) {
          expect(JSON.parse(String(init?.body))).toEqual({ p_company_id: "authorized-company" });
          return Response.json(response, { status: http });
        }
        expect(url.searchParams.get("company_id")).toBe("eq.authorized-company");
        return Response.json(status === "empty" ? [] : [{ seq: "1", entry_no: "RK-2026-0001" }]);
      },
    },
  });
  const company: CompanyContext["company"] = { id: "authorized-company", name: "Company", nui: null, color: null, vat_registered: true };
  const verified = await getVerification({ db, company, role: "owner" });
  expect(verified.result).toEqual(seq ? { status, seq } : { status });
  expect(requests.map((url) => url.pathname)).toEqual(["/rest/v1/journal_entries", "/rest/v1/rpc/verify_chain"]);
});
