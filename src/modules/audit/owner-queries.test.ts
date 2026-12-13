import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { CompanyContext } from "../tenancy/queries";
import { getOwnerHashedEntry } from "./owner-queries";

const company = { id: "company" };
const entry = { seq: "90071992547409993", entry_no: "RK|9", entry_date: "2027-01-12", description: "Një\\dy\ntre",
  prev_hash: "a".repeat(64), reversal_of: "reversed" };

function fixture(role: string, reply: () => Response) {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    expect(url.pathname).toBe("/rest/v1/journal_lines");
    expect(url.searchParams.get("company_id")).toBe("eq.company");
    expect(url.searchParams.get("journal_entries.seq")).toBe(`eq.${entry.seq}`);
    expect(url.searchParams.get("order")).toBe("line_no.asc");
    expect(url.searchParams.get("select")).toContain("debit::text,credit::text");
    return reply();
  });
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch } });
  return { context: { company, db, role } as unknown as CompanyContext, fetch };
}

describe.each(["owner", "admin"])("CEO verification details for %s", (role) => {
  it("reproduces the v2 payload from one company entry with exact money and escapes", async () => {
    const { context, fetch } = fixture(role, () => Response.json([
      { line_no: 1, debit: "900719925474099.99", credit: "0.00", partner_id: null, vat_role: null,
        accounts: { code: "1|2" }, vat_codes: null, journal_entries: entry },
      { line_no: 2, debit: "0.00", credit: "900719925474099.99", partner_id: "partner", vat_role: "tax",
        accounts: { code: "3" }, vat_codes: { code: "in" }, journal_entries: entry },
    ]));
    expect(await getOwnerHashedEntry(context, entry.seq)).toBe(
      `v2|company|90071992547409993|RK\\|9|2027-01-12|Një\\\\dy\\ntre|reversed|${entry.prev_hash}\n` +
      "L|1|1\\|2|900719925474099.99|0.00|-|-|-\nL|2|3|0.00|900719925474099.99|partner|in|tax",
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("handles absence and database errors", async () => {
    await expect(getOwnerHashedEntry(fixture(role, () => Response.json([])).context, entry.seq)).resolves.toBeNull();
    const error = { code: "42501", message: "denied" };
    await expect(getOwnerHashedEntry(fixture(role, () => Response.json(error, { status: 403 })).context, entry.seq))
      .rejects.toEqual(error);
  });
});
