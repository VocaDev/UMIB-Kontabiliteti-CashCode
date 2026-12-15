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

const { sealMonth, sendMonthReport } = await import("./actions");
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

describe("sendMonthReport", () => {
  const REPORT = "22222222-2222-4222-8222-222222222222";
  beforeEach(() => { answer = { data: REPORT, error: null }; });

  it("calls send_month_report with the month and the trimmed note, and refreshes the report pages", async () => {
    expect(await sendMonthReport(PERIOD, "  Janari u kontrollua.  ")).toEqual({ ok: true, reportId: REPORT });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("send_month_report", { p_period_id: PERIOD, p_note: "Janari u kontrollua." });
    for (const path of ["/periods", "/month", "/summary", "/reports"]) expect(revalidatePath).toHaveBeenCalledWith(path);
  });

  it("sends no note when there is none or it is blank", async () => {
    for (const note of [undefined, null, "", "   "]) {
      rpc.mockClear();
      expect(await sendMonthReport(PERIOD, note)).toEqual({ ok: true, reportId: REPORT });
      expect(rpc).toHaveBeenCalledExactlyOnceWith("send_month_report", { p_period_id: PERIOD, p_note: null });
    }
  });

  it("refuses a month that isn't one, or a note that isn't text, before calling the database", async () => {
    for (const [periodId, note] of [[null, "ok"], ["october", "ok"], [PERIOD, 12], [PERIOD, { text: "ok" }], [PERIOD, "a\u0000b"]]) {
      expect(await sendMonthReport(periodId, note)).toEqual({ ok: false, code: "invalid" });
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("takes a note of 2000 characters and refuses a longer one with KX007", async () => {
    expect(await sendMonthReport(PERIOD, "a".repeat(2000))).toEqual({ ok: true, reportId: REPORT });
    rpc.mockClear();
    expect(await sendMonthReport(PERIOD, "a".repeat(2001))).toEqual({ ok: false, code: "KX007" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a signed-out user and never calls the database", async () => {
    signedIn = false;
    expect(await sendMonthReport(PERIOD, "ok")).toEqual({ ok: false, code: "signedOut" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("passes on the database's codes, and nothing else from its error", async () => {
    for (const code of ["KX006", "KX007", "KX010", "KX022"]) {
      answer = { data: null, error: { message: code } };
      expect(await sendMonthReport(PERIOD, "ok")).toEqual({ ok: false, code });
    }
    for (const message of ["KX004", "permission denied for function send_month_report", "KX022: not sealed"]) {
      answer = { data: null, error: { message } };
      expect(await sendMonthReport(PERIOD, "ok")).toEqual({ ok: false, code: "failed" });
    }
    answer = { data: null, error: null };
    expect(await sendMonthReport(PERIOD, "ok")).toEqual({ ok: false, code: "failed" });
    answer = new Error("network down");
    expect(await sendMonthReport(PERIOD, "ok")).toEqual({ ok: false, code: "failed" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
