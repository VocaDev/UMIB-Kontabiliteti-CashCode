import { beforeEach, describe, expect, it, vi } from "vitest";

// A fake Supabase client: the user, and partners.insert(...).select(...).single() with a scripted answer.
let signedIn = true;
let answer: { data: unknown; error: { code: string } | null };
const inserted: unknown[] = [];

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: signedIn ? { id: "user-1" } : null } }) },
    from: () => ({ insert: (row: unknown) => (inserted.push(row), { select: () => ({ single: async () => answer }) }) }),
  }),
}));

const { addSupplier } = await import("./supplier-actions");

const COMPANY = "11111111-1111-4111-8111-111111111111";
const NEW = { id: "22222222-2222-4222-8222-222222222222", name: "Furnitori i Ri SH.P.K." };

beforeEach(() => {
  signedIn = true;
  answer = { data: NEW, error: null };
  inserted.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("addSupplier (B15)", () => {
  it("adds a supplier to the company with the trimmed name and the NUI without spaces, and returns it", async () => {
    expect(await addSupplier({ companyId: COMPANY, name: "  Furnitori i Ri SH.P.K. ", nui: "810 000 001" })).toEqual({ ok: true, partner: NEW });
    expect(inserted).toEqual([{ name: "Furnitori i Ri SH.P.K.", nui: "810000001", kind: "supplier", company_id: COMPANY }]);
  });

  it("takes no NUI, and checks the name and the NUI as the partners module does", async () => {
    expect(await addSupplier({ companyId: COMPANY, name: "Kioska", nui: "" })).toMatchObject({ ok: true });
    expect(inserted[0]).toMatchObject({ nui: null });
    expect(await addSupplier({ companyId: COMPANY, name: "  ", nui: "" })).toEqual({ ok: false, code: "name" });
    expect(await addSupplier({ companyId: COMPANY, name: "Kioska", nui: "12345" })).toEqual({ ok: false, code: "nui" });
    expect(inserted).toHaveLength(1);
  });

  it("passes on a NUI the company already has, and RLS refusing the owner", async () => {
    answer = { data: null, error: { code: "23505" } };
    expect(await addSupplier({ companyId: COMPANY, name: "Kioska", nui: "810000001" })).toEqual({ ok: false, code: "duplicateNui" });
    answer = { data: null, error: { code: "42501" } };
    expect(await addSupplier({ companyId: COMPANY, name: "Kioska", nui: "" })).toEqual({ ok: false, code: "unauthorized" });
  });

  it("needs a signed-in user and a company id", async () => {
    signedIn = false;
    expect(await addSupplier({ companyId: COMPANY, name: "Kioska", nui: "" })).toEqual({ ok: false, code: "signedOut" });
    expect(await addSupplier({ companyId: "company", name: "Kioska", nui: "" })).toEqual({ ok: false, code: "unauthorized" });
    expect(inserted).toEqual([]);
  });
});
