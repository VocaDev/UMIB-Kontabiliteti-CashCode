// "Klient i ri" step 1 (#234): addClient checks the form, calls create_company as the user and opens the client.
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const getUser = vi.fn();
const set = vi.fn();
vi.mock("next/headers", () => ({ cookies: async () => ({ set }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({ createClient: async () => ({ rpc, auth: { getUser } }) }));
vi.mock("../invoices/payment", () => ({ todayInKosovo: () => "2026-12-23" }));
vi.mock("../../components/shell/preferences", () => ({ BUSINESS_PERIOD_COOKIE: "kontix-business-period", CLIENT_COOKIE: "kontix-client" }));

const { addClient } = await import("./client-actions");

const COMPANY = "11111111-1111-4111-8111-111111111111";
function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}
const valid = { name: "  Furra   Dardania ", nui: "810 000 000", businessKind: "trade", vatRegistered: "yes" };

beforeEach(() => {
  rpc.mockReset();
  getUser.mockReset();
  set.mockReset();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
});

describe("addClient", () => {
  it("refuses a bad form with the fields' messages, and calls nothing", async () => {
    const result = await addClient(form({ name: "", nui: "12", businessKind: "x", vatRegistered: "" }));
    expect(result).toMatchObject({ ok: false, code: "invalid" });
    if (result.ok || result.code !== "invalid") throw new Error("unexpected");
    expect(Object.keys(result.fields).sort()).toEqual(["businessKind", "name", "nui", "vatRegistered"]);
    expect(rpc).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });

  it("creates the company as the signed-in user, with the cleaned values, and opens it as the client", async () => {
    rpc.mockResolvedValue({ data: COMPANY, error: null });
    expect(await addClient(form(valid))).toEqual({ ok: true, companyId: COMPANY });
    expect(rpc).toHaveBeenCalledWith("create_company",
      { p_name: "Furra Dardania", p_nui: "810000000", p_business_kind: "trade", p_vat_registered: true, p_year: 2026 });
    expect(set).toHaveBeenCalledWith("kontix-client", COMPANY, expect.objectContaining({ path: "/", sameSite: "lax" }));
  });

  it("opens the books in the month that was chosen, also last year's, and in this month without a choice", async () => {
    rpc.mockResolvedValue({ data: COMPANY, error: null });
    for (const [startMonth, year, month] of [["2026-10", 2026, "2026-10"], ["2026-01", 2026, "2026-01"], ["2025-12", 2026, "2026-12"], ["x", 2026, "2026-12"], ["", 2026, "2026-12"]] as const) {
      await addClient(form({ ...valid, startMonth }));
      expect(rpc).toHaveBeenLastCalledWith("create_company", expect.objectContaining({ p_year: year }));
      expect(set).toHaveBeenLastCalledWith("kontix-business-period", month, expect.objectContaining({ path: "/" }));
    }
  });

  it("passes VAT 'no' as false", async () => {
    rpc.mockResolvedValue({ data: COMPANY, error: null });
    await addClient(form({ ...valid, vatRegistered: "no" }));
    expect(rpc).toHaveBeenCalledWith("create_company", expect.objectContaining({ p_vat_registered: false }));
  });

  it("answers signedOut with no user, and calls nothing", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    expect(await addClient(form(valid))).toEqual({ ok: false, code: "signedOut" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers signedOut on KX006, and failed on any other error, without opening a client", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "KX006" } });
    expect(await addClient(form(valid))).toEqual({ ok: false, code: "signedOut" });
    rpc.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    expect(await addClient(form(valid))).toEqual({ ok: false, code: "failed" });
    rpc.mockRejectedValueOnce(new Error("network"));
    expect(await addClient(form(valid))).toEqual({ ok: false, code: "failed" });
    expect(set).not.toHaveBeenCalled();
  });
});
