import { beforeEach, describe, expect, it, vi } from "vitest";

// A fake Supabase client: only the user and rpc, which is all the action uses.
let signedIn = true;
let answer: { data: unknown; error: { message: string } | null } | Error;
const rpc = vi.fn(async () => {
  if (answer instanceof Error) throw answer;
  return answer;
});

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: signedIn ? { id: "user-1" } : null } }) }, rpc }),
}));

const { sealMonth } = await import("./actions");
const { revalidatePath } = await import("next/cache");

const PERIOD = "11111111-1111-4111-8111-111111111111";
const input = { periodId: PERIOD, reason: "  TVSH-ja u dorëzua në EDI  " };

beforeEach(() => {
  signedIn = true;
  answer = { data: { period_id: PERIOD, status: "sealed" }, error: null };
  rpc.mockClear();
  vi.mocked(revalidatePath).mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("sealMonth", () => {
  it("calls seal_period with the month and the trimmed reason, and refreshes the month", async () => {
    expect(await sealMonth(input)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("seal_period", { p_period_id: PERIOD, p_reason: "TVSH-ja u dorëzua në EDI" });
    expect(revalidatePath).toHaveBeenCalledWith("/month");
  });

  it("asks for a reason before calling the database", async () => {
    for (const reason of ["", "   ", undefined]) expect(await sealMonth({ periodId: PERIOD, reason })).toEqual({ ok: false, code: "KX016" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses input that is not a month and a short reason", async () => {
    for (const bad of [null, "x", { periodId: "october", reason: "ok" }, { periodId: PERIOD, reason: "a".repeat(501) },
      { periodId: PERIOD, reason: "a\u0000b" }]) {
      expect(await sealMonth(bad)).toEqual({ ok: false, code: "invalid" });
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a signed-out user and never calls the database", async () => {
    signedIn = false;
    expect(await sealMonth(input)).toEqual({ ok: false, code: "signedOut" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("passes on the database's codes, and nothing else from its error", async () => {
    for (const code of ["KX004", "KX006", "KX008", "KX009", "KX016"]) {
      answer = { data: null, error: { message: code } };
      expect(await sealMonth(input)).toEqual({ ok: false, code });
    }
    answer = { data: null, error: { message: "permission denied for table periods" } };
    expect(await sealMonth(input)).toEqual({ ok: false, code: "failed" });
    answer = new Error("network down");
    expect(await sealMonth(input)).toEqual({ ok: false, code: "failed" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
