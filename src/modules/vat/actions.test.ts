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

const { fileVatReturn } = await import("./actions");
const { revalidatePath } = await import("next/cache");

const PERIOD = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  signedIn = true;
  answer = { data: { id: "r1", edi_ref: "EDI-778" }, error: null };
  rpc.mockClear();
  vi.mocked(revalidatePath).mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("fileVatReturn", () => {
  it("calls file_vat_return with the month and the trimmed EDI number, and refreshes Muaji", async () => {
    expect(await fileVatReturn({ periodId: PERIOD, ediRef: " EDI-778 " })).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("file_vat_return", { p_period_id: PERIOD, p_edi_ref: "EDI-778" });
    expect(revalidatePath).toHaveBeenCalledWith("/month");
  });

  it("asks for the EDI number before calling the database, and needs a signed-in user", async () => {
    expect(await fileVatReturn({ periodId: PERIOD, ediRef: "  " })).toEqual({ ok: false, code: "KX016" });
    signedIn = false;
    expect(await fileVatReturn({ periodId: PERIOD, ediRef: "EDI-778" })).toEqual({ ok: false, code: "signedOut" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("passes on the database's refusals: filed twice, a problem left, the month running, the owner", async () => {
    for (const code of ["KX010", "KX009", "KX017", "KX006"]) {
      answer = { data: null, error: { message: code } };
      expect(await fileVatReturn({ periodId: PERIOD, ediRef: "EDI-778" })).toEqual({ ok: false, code });
    }
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("turns a lost connection into 'failed' and logs only the error's name", async () => {
    answer = new Error("offline");
    expect(await fileVatReturn({ periodId: PERIOD, ediRef: "EDI-778" })).toEqual({ ok: false, code: "failed" });
    expect(console.error).toHaveBeenCalledWith("file VAT return failed", "Error");
  });
});
