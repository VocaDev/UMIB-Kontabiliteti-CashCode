import { describe, expect, it } from "vitest";
import { getPayrollMonth } from "./queries";

const P = "33333333-3333-4333-8333-333333333333";
const db = (data: unknown, error: { code?: string; message?: string } | null = null) => {
  const calls: unknown[][] = [];
  return { calls, client: { rpc: async (...args: unknown[]) => (calls.push(args), { data, error }) } as never };
};

describe("getPayrollMonth", () => {
  it("reads payroll_preview into the screen's shape", async () => {
    const one = db({
      period_id: P, year: 2026, month: 12, status: "open", run_id: null, entry_id: null, minimum_wage: "500.00",
      employees: [{ employee_id: "e1", name: "Besa", gross: "450.00", employee_pension: "22.50", wage_tax: "14.20", net: "413.30",
        employer_pension: "22.50", below_minimum: true }],
      totals: { gross: "450.00", employee_pension: "22.50", wage_tax: "14.20", net: "413.30", employer_pension: "22.50" },
      payments: [{ kind: "wm", amount: "14.20", due: "2027-01-15" }],
    });
    expect(await getPayrollMonth(one.client, P)).toEqual({
      periodId: P, year: 2026, month: 12, status: "open", runId: null, entryId: null, minimumWage: "500.00",
      people: [{ employeeId: "e1", name: "Besa", gross: "450.00", employeePension: "22.50", wageTax: "14.20", net: "413.30",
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
