import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import { PAYROLL_ERROR_CODES, payrollErrorKey } from "./errors";
import { parseEmployeeChange, parseNewEmployee } from "./schema";

// The actions run with a fake session and a fake database: who may do what is tested in
// supabase/tests/database/payroll.test.sql.
const C = "11111111-1111-4111-8111-111111111111";
const EMP = "22222222-2222-4222-8222-222222222222";
const PERIOD = "33333333-3333-4333-8333-333333333333";
let signedIn = true;
type Reply = { data: unknown; error: { code?: string; message?: string } | null };
let reply: Reply = { data: { id: EMP }, error: null };
const calls: unknown[][] = [];
const chain = {
  insert: (row: unknown) => (calls.push(["insert", row]), chain),
  update: (row: unknown) => (calls.push(["update", row]), chain),
  eq: (column: string, value: unknown) => (calls.push(["eq", column, value]), chain),
  select: () => chain,
  single: async () => reply,
  then: (resolve: (value: Reply) => unknown) => resolve(reply),
};
const rpc = vi.fn<(name: string, args: unknown) => Promise<Reply>>(async () => reply);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({
    rpc, from: (table: string) => (calls.push(["from", table]), chain),
    auth: { getUser: async () => ({ data: { user: signedIn ? { id: "u1" } : null } }) },
  }),
}));

const { addEmployee, postPayroll, updateEmployee } = await import("./actions");
const { revalidatePath } = await import("next/cache");
const arta = { companyId: C, name: " Arta ", gross: "1 200,50", startDate: "2026-12-01", endDate: "" };

beforeEach(() => {
  signedIn = true;
  reply = { data: { id: EMP }, error: null };
  calls.length = 0;
  vi.clearAllMocks();
});

describe("the employee input", () => {
  it("trims the name and reads the gross as the person typed it", () => {
    expect(parseNewEmployee(arta)).toEqual({ ok: true, data: { companyId: C, name: "Arta", gross: "1200.50", startDate: "2026-12-01", endDate: null } });
  });

  it.each([
    ["no name", { ...arta, name: "  " }],
    ["a gross of zero", { ...arta, gross: "0" }],
    ["an ambiguous gross", { ...arta, gross: "1.234" }],
    ["a negative gross", { ...arta, gross: "-800" }],
    ["a date that doesn't exist", { ...arta, startDate: "2026-02-30" }],
    ["an end before the start", { ...arta, endDate: "2026-11-30" }],
    ["a company id that isn't a UUID", { ...arta, companyId: "COMP_02" }],
  ])("refuses %s", (_name, input) => {
    expect(parseNewEmployee(input)).toEqual({ ok: false, code: "invalid" });
  });

  it("needs the employee's id to change one", () => {
    expect(parseEmployeeChange({ ...arta, id: EMP, endDate: "2026-12-31" })).toMatchObject({ ok: true, data: { id: EMP, endDate: "2026-12-31" } });
    expect(parseEmployeeChange(arta)).toEqual({ ok: false, code: "invalid" });
  });
});

describe("addEmployee and updateEmployee", () => {
  it("adds an employee as the user and refreshes the page", async () => {
    expect(await addEmployee(arta)).toEqual({ ok: true, data: { id: EMP } });
    expect(calls).toContainEqual(["insert", { company_id: C, name: "Arta", gross: "1200.50", start_date: "2026-12-01", end_date: null }]);
    expect(revalidatePath).toHaveBeenCalledWith("/salaries");
  });

  it("says notAllowed when RLS refuses the owner, and checks the input first", async () => {
    reply = { data: null, error: { code: "42501" } };
    expect(await addEmployee(arta)).toEqual({ ok: false, code: "notAllowed" });
    calls.length = 0;
    expect(await addEmployee({ ...arta, gross: "abc" })).toEqual({ ok: false, code: "invalid" });
    expect(calls).toEqual([]);
  });

  it("changes an employee, and says notFound when nothing was changed", async () => {
    reply = { data: [{ id: EMP }], error: null };
    expect(await updateEmployee({ ...arta, id: EMP, endDate: "2026-12-31" })).toEqual({ ok: true, data: null });
    expect(calls).toContainEqual(["eq", "id", EMP]);
    reply = { data: [], error: null };
    expect(await updateEmployee({ ...arta, id: EMP })).toEqual({ ok: false, code: "notFound" });
  });

  it("refuses everything when nobody is signed in", async () => {
    signedIn = false;
    expect(await addEmployee(arta)).toEqual({ ok: false, code: "signedOut" });
    expect(await postPayroll(PERIOD)).toEqual({ ok: false, code: "signedOut" });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("postPayroll", () => {
  it("posts the month through post_payroll", async () => {
    reply = { data: "run-1", error: null };
    expect(await postPayroll(PERIOD)).toEqual({ ok: true, data: { runId: "run-1" } });
    expect(rpc).toHaveBeenCalledWith("post_payroll", { p_period_id: PERIOD });
    expect(revalidatePath).toHaveBeenCalledWith("/salaries");
  });

  it.each([
    ["KX010", "alreadyPosted"], ["KX004", "sealed"], ["KX006", "notAllowed"], ["KX007", "nobodyToPay"],
    ["KX003", "accountMissing"], ["KX001", "failed"], ["connection reset", "failed"],
  ])("maps %s to %s", async (message, expected) => {
    reply = { data: null, error: { message } };
    expect(await postPayroll(PERIOD)).toEqual({ ok: false, code: expected });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses a period id that isn't a UUID before the database", async () => {
    expect(await postPayroll("2026-12")).toEqual({ ok: false, code: "invalid" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("turns an unexpected error into failed", async () => {
    rpc.mockRejectedValueOnce(new Error("boom"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect(await postPayroll(PERIOD)).toEqual({ ok: false, code: "failed" });
  });
});

it("has a message for every code, in Albanian and in English", () => {
  for (const code of PAYROLL_ERROR_CODES) {
    const key = payrollErrorKey(code);
    expect((sq as Record<string, string>)[key], key).toBeTruthy();
    expect((en as Record<string, string>)[key], key).toBeTruthy();
  }
});
