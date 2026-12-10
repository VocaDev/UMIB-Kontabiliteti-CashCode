import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseNewAccount } from "./account-schema";

// A fake Supabase client: the user and accounts.insert(...).select("id").single(), all the action uses.
let signedIn = true;
let answer: { data: { id: string } | null; error: { code: string; message: string } | null };
const insert = vi.fn();
const from = vi.fn(() => ({ insert: (row: unknown) => { insert(row); return { select: () => ({ single: async () => answer }) }; } }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: signedIn ? { id: "user-1" } : null } }) }, from }),
}));

const { addAccount } = await import("./account-actions");
const { revalidatePath } = await import("next/cache");

const COMPANY = "11111111-1111-4111-8111-111111111111";
const input = { companyId: COMPANY, code: " 6290 ", nameSq: " Shpenzime të tjera ", nameEn: "", type: "expense" };

beforeEach(() => {
  signedIn = true;
  answer = { data: { id: "acc-1" }, error: null };
  insert.mockClear();
  from.mockClear();
  vi.mocked(revalidatePath).mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("parseNewAccount", () => {
  it("trims the fields and keeps no empty English name", () => {
    expect(parseNewAccount(input)).toEqual({ ok: true, data: { companyId: COMPANY, code: "6290", nameSq: "Shpenzime të tjera", nameEn: null, type: "expense" } });
    expect(parseNewAccount({ ...input, nameEn: " Other expenses " })).toMatchObject({ ok: true, data: { nameEn: "Other expenses" } });
  });

  it("refuses a missing code or Albanian name, an unknown type, a bad company id and overlong text", () => {
    for (const bad of [
      null, "x", { ...input, code: "  " }, { ...input, nameSq: "" }, { ...input, type: "income" }, { ...input, type: undefined },
      { ...input, companyId: "not-a-uuid" }, { ...input, code: "1".repeat(21) }, { ...input, nameSq: "a".repeat(201) }, { ...input, nameEn: "a".repeat(201) },
    ]) expect(parseNewAccount(bad)).toEqual({ ok: false, code: "invalid" });
  });
});

describe("addAccount", () => {
  it("inserts a postable, active account as the user and refreshes the chart", async () => {
    expect(await addAccount(input)).toEqual({ ok: true, data: { accountId: "acc-1" } });
    expect(from).toHaveBeenCalledExactlyOnceWith("accounts");
    expect(insert).toHaveBeenCalledExactlyOnceWith({
      company_id: COMPANY, code: "6290", name_sq: "Shpenzime të tjera", name_en: null, type: "expense", is_postable: true, is_active: true,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/chart-of-accounts");
  });

  it("checks the input before the database", async () => {
    expect(await addAccount({ ...input, type: "x" })).toEqual({ ok: false, code: "invalid" });
    expect(from).not.toHaveBeenCalled();
  });

  it("asks a signed-out user to sign in", async () => {
    signedIn = false;
    expect(await addAccount(input)).toEqual({ ok: false, code: "signedOut" });
    expect(from).not.toHaveBeenCalled();
  });

  it("maps a taken code, a refusal of row security and anything else", async () => {
    const cases = [["23505", "codeTaken"], ["42501", "KX006"], ["23514", "failed"], ["PGRST301", "failed"]] as const;
    for (const [dbCode, code] of cases) {
      answer = { data: null, error: { code: dbCode, message: "…" } };
      expect(await addAccount(input)).toEqual({ ok: false, code });
    }
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("returns 'failed' when the client throws", async () => {
    from.mockImplementationOnce(() => { throw new Error("network"); });
    expect(await addAccount(input)).toEqual({ ok: false, code: "failed" });
  });
});
