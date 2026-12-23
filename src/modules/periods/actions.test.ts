import { beforeEach, describe, expect, it, vi } from "vitest";

// A fake Supabase client: only the user and rpc, which is all the action uses.
let signedIn = true;
let answer: { data: unknown; error: { message: string } | null } | Error;
const rpc = vi.fn(async () => {
  if (answer instanceof Error) throw answer;
  return answer;
});

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// after() runs its work once the response is sent; here it only keeps it, for the test to run.
const afterwards: (() => unknown)[] = [];
vi.mock("next/server", () => ({ after: (work: () => unknown) => void afterwards.push(work) }));
const wakeWorker = vi.fn();
vi.mock("../ai/wake", () => ({ wakeWorker }));
// The months sealMonthsBeforeStart reads: one by its id, or the open ones of the company.
type Month = { id: string; year: number; month: number; status: string; company_id: string };
let months: Month[] = [];
const from = () => {
  const filters: [string, unknown][] = [];
  const rows = () => months.filter((row) => filters.every(([key, value]) => row[key as keyof Month] === value));
  const query = { select: () => query, eq: (key: string, value: unknown) => { filters.push([key, value]); return query; },
    maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
    then: (done: (value: unknown) => unknown) => Promise.resolve({ data: rows(), error: null }).then(done) };
  return query;
};
let start = "2026-12";
vi.mock("./start", async (original) => ({ ...(await original<object>()), getFirstRealMonth: async () => start }));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: signedIn ? { id: "user-1" } : null } }) }, rpc, from }),
}));

const { approveReopen, closeYear, reopenMonth, sealMonth, sealMonthsBeforeStart, sendMonthReport } = await import("./actions");
const { revalidatePath } = await import("next/cache");

const PERIOD = "11111111-1111-4111-8111-111111111111";
const input = { periodId: PERIOD, reason: "  TVSH-ja u dorëzua në EDI  " };

beforeEach(() => {
  signedIn = true;
  answer = { data: { period_id: PERIOD, status: "sealed" }, error: null };
  rpc.mockClear();
  afterwards.length = 0;
  wakeWorker.mockClear();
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

describe("reopenMonth and approveReopen", () => {
  const REQUEST = "33333333-3333-4333-8333-333333333333";
  beforeEach(() => { answer = { data: { period_id: PERIOD, status: "reopened" }, error: null }; });

  it("calls reopen_period with the trimmed reason and says if the accountant must approve first", async () => {
    expect(await reopenMonth({ periodId: PERIOD, reason: "  Mungon një faturë " })).toEqual({ ok: true, status: "reopened" });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("reopen_period", { p_period_id: PERIOD, p_reason: "Mungon një faturë" });
    expect(revalidatePath).toHaveBeenCalledWith("/month");
    answer = { data: { period_id: PERIOD, status: "requested" }, error: null };
    expect(await reopenMonth(input)).toEqual({ ok: true, status: "requested" });
  });

  it("calls approve_period_reopen with the request", async () => {
    expect(await approveReopen(REQUEST)).toEqual({ ok: true, status: "reopened" });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("approve_period_reopen", { p_request_id: REQUEST });
  });

  it("refuses a missing reason, bad input and a signed-out user before calling the database", async () => {
    expect(await reopenMonth({ periodId: PERIOD, reason: " " })).toEqual({ ok: false, code: "KX016" });
    expect(await reopenMonth({ periodId: "october", reason: "ok" })).toEqual({ ok: false, code: "invalid" });
    for (const bad of [null, "r1", { id: REQUEST }]) expect(await approveReopen(bad)).toEqual({ ok: false, code: "invalid" });
    signedIn = false;
    expect(await reopenMonth(input)).toEqual({ ok: false, code: "signedOut" });
    expect(await approveReopen(REQUEST)).toEqual({ ok: false, code: "signedOut" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("passes on the database's codes, and nothing else from its error", async () => {
    for (const code of ["KX006", "KX008", "KX010", "KX016", "KX022", "KX025"]) {
      answer = { data: null, error: { message: code } };
      expect(await reopenMonth(input)).toEqual({ ok: false, code });
      expect(await approveReopen(REQUEST)).toEqual({ ok: false, code });
    }
    for (const bad of [{ data: null, error: { message: "permission denied for table periods" } }, { data: null, error: null }, new Error("network down")]) {
      answer = bad;
      expect(await reopenMonth(input)).toEqual({ ok: false, code: "failed" });
    }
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

  it("wakes the worker after the answer, so the PDF is made without another job (#390)", async () => {
    await sendMonthReport(PERIOD, "ok");
    expect(wakeWorker).not.toHaveBeenCalled();
    expect(afterwards).toHaveLength(1);
    await afterwards[0]();
    expect(wakeWorker).toHaveBeenCalledOnce();
  });

  it("doesn't wake it when the report was refused (the month isn't sealed)", async () => {
    answer = { data: null, error: { message: "KX022" } };
    expect(await sendMonthReport(PERIOD, "ok")).toEqual({ ok: false, code: "KX022" });
    expect(afterwards).toEqual([]);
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
    for (const code of ["KX006", "KX007", "KX010", "KX022", "KX023"]) {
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

describe("closeYear", () => {
  const year = { companyId: PERIOD, year: 2025 };

  it("closes the year of the company on the page, and refreshes Viti, Muaji and the statements", async () => {
    expect(await closeYear(year)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("close_year", { p_company_id: PERIOD, p_year: 2025 });
    for (const path of ["/year-end", "/month", "/business-reports/official"]) expect(revalidatePath).toHaveBeenCalledWith(path);
  });

  it("refuses input that isn't a company and a year, and a signed-out user, before the database", async () => {
    for (const bad of [null, {}, { ...year, companyId: "x" }, { ...year, year: "2025" }, { ...year, year: 2025.5 }, { ...year, year: 1999 }]) {
      expect(await closeYear(bad)).toEqual({ ok: false, code: "invalid" });
    }
    signedIn = false;
    expect(await closeYear(year)).toEqual({ ok: false, code: "signedOut" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("passes on the database's codes, and nothing else from its error", async () => {
    for (const code of ["KX004", "KX006", "KX008", "KX010", "KX017", "KX024"]) {
      answer = { data: null, error: { message: code } };
      expect(await closeYear(year)).toEqual({ ok: false, code });
    }
    answer = { data: null, error: { message: "permission denied for function close_year" } };
    expect(await closeYear(year)).toEqual({ ok: false, code: "failed" });
    answer = new Error("network down");
    expect(await closeYear(year)).toEqual({ ok: false, code: "failed" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("sealMonthsBeforeStart", () => {
  const month = (number: number, over: Partial<Month> = {}): Month =>
    ({ id: number === 12 ? PERIOD : `m${number}`, year: 2026, month: number, status: "open", company_id: "a", ...over });
  const sealed = () => rpc.mock.calls.map((call) => (call as unknown as [string, { p_period_id: string }])[1].p_period_id);
  beforeEach(() => { start = "2026-12"; months = [12, 3, 10, 2].map((number) => month(number)); });

  it("seals only the open months before the company started, oldest first, with one reason", async () => {
    start = "2026-10";
    months.push(month(1, { status: "sealed" }), month(4, { id: "other", company_id: "b" }));
    expect(await sealMonthsBeforeStart(input)).toEqual({ ok: true });
    expect(sealed()).toEqual(["m2", "m3"]);
    expect(rpc).toHaveBeenCalledWith("seal_period", { p_period_id: "m2", p_reason: "TVSH-ja u dorëzua në EDI" });
    expect(revalidatePath).toHaveBeenCalledWith("/month");
  });

  it("stops at the first refusal of the database and says why", async () => {
    rpc.mockResolvedValueOnce({ data: {}, error: null });
    answer = { data: null, error: { message: "KX009" } };
    expect(await sealMonthsBeforeStart(input)).toEqual({ ok: false, code: "KX009" });
    expect(sealed()).toEqual(["m2", "m3"]);
    // The first one is sealed, so the pages are refreshed all the same.
    expect(revalidatePath).toHaveBeenCalled();
  });

  it("seals nothing without a reason, signed out, or for a month the user can't see", async () => {
    expect(await sealMonthsBeforeStart({ periodId: PERIOD, reason: " " })).toEqual({ ok: false, code: "KX016" });
    signedIn = false;
    expect(await sealMonthsBeforeStart(input)).toEqual({ ok: false, code: "signedOut" });
    signedIn = true;
    months = [];
    expect(await sealMonthsBeforeStart(input)).toEqual({ ok: false, code: "KX006" });
    expect(rpc).not.toHaveBeenCalled();
  });
});
