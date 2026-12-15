import { describe, expect, it } from "vitest";
import { getPayrollAccounts, getPayrollMonth } from "./queries";

const P = "33333333-3333-4333-8333-333333333333";
const db = (data: unknown, error: { code?: string; message?: string } | null = null) => {
  const calls: unknown[][] = [];
  return { calls, client: { rpc: async (...args: unknown[]) => (calls.push(args), { data, error }) } as never };
};

describe("getPayrollMonth", () => {
  it("reads payroll_preview into the screen's shape", async () => {
    const one = db({
      period_id: P, year: 2026, month: 12, status: "open", run_id: null, entry_id: null, minimum_wage: "500.00",
      employees: [{ employee_id: "e1", name: "Blerta", gross: "450.00", employee_pension: "22.50", wage_tax: "14.20", net: "413.30",
        employer_pension: "22.50", below_minimum: true }],
      totals: { gross: "450.00", employee_pension: "22.50", wage_tax: "14.20", net: "413.30", employer_pension: "22.50" },
      payments: [{ kind: "wm", amount: "14.20", due: "2027-01-15" }],
    });
    expect(await getPayrollMonth(one.client, P)).toEqual({
      periodId: P, year: 2026, month: 12, status: "open", runId: null, entryId: null, minimumWage: "500.00",
      people: [{ employeeId: "e1", name: "Blerta", gross: "450.00", employeePension: "22.50", wageTax: "14.20", net: "413.30",
        employerPension: "22.50", belowMinimum: true }],
      totals: { gross: "450.00", employeePension: "22.50", wageTax: "14.20", net: "413.30", employerPension: "22.50" },
      payments: [{ kind: "wm", amount: "14.20", due: "2027-01-15" }],
    });
    expect(one.calls).toEqual([["payroll_preview", { p_period_id: P }]]);
  });

  it("returns null for another company's month, and throws with the code only otherwise", async () => {
    expect(await getPayrollMonth(db(null, { code: "P0001", message: "KX006" }).client, P)).toBeNull();
    await expect(getPayrollMonth(db(null, { code: "08006", message: "connection reset" }).client, P))
      .rejects.toThrow("payroll_preview failed (08006)");
  });
});

describe("getPayrollAccounts", () => {
  it("reads the five accounts of the company's chart, with the Albanian name when there is no English one", async () => {
    const calls: unknown[][] = [];
    const query = { select: (...a: unknown[]) => (calls.push(["select", ...a]), query), eq: (...a: unknown[]) => (calls.push(["eq", ...a]), query),
      in: async (...a: unknown[]) => (calls.push(["in", ...a]), { data: [{ code: "6100", name_sq: "Pagat bruto", name_en: null }], error: null }) };
    const client = { from: (table: string) => (calls.push(["from", table]), query) } as never;
    expect(await getPayrollAccounts(client, "c1")).toEqual([{ code: "6100", nameSq: "Pagat bruto", nameEn: "Pagat bruto" }]);
    expect(calls).toEqual([["from", "accounts"], ["select", "code, name_sq, name_en"], ["eq", "company_id", "c1"],
      ["in", "code", ["6100", "6110", "4110", "4210", "4310"]]]);
  });
});
