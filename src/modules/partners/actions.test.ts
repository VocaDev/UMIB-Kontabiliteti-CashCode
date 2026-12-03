import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { resolveCompany } from "../tenancy/queries";
import { savePartner } from "./actions";
import { PARTNER_NAME_LIMIT } from "./schema";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../tenancy/queries", () => ({ resolveCompany: vi.fn() }));
vi.mock("../ledger/queries", () => ({ getPostingAccounts: vi.fn() }));

const COMPANY = { id: "company-a", name: "Company A", nui: null, color: null, vat_registered: true };
const PARTNER = "aa1b2c3d-abcd-eeff-1010-123456789abc";

function form(values = {}) {
  const input = new FormData();
  for (const [key, value] of Object.entries({ name: " Partner A ", nui: "012 345 678", kind: "both", ...values })) {
    input.set(key, String(value));
  }
  return input;
}

const request = vi.fn<(request: Request) => Promise<Response>>();

function signIn(role: "admin" | "accountant" | "owner" = "admin") {
  const db = createClient("https://kontix.test", "test-key", {
    global: { fetch: (url, init) => request(new Request(url, init)) },
  });
  vi.mocked(resolveCompany).mockResolvedValue({ status: "ready", db, company: COMPANY, role, memberships: [] });
}

beforeEach(() => {
  vi.resetAllMocks();
  signIn();
  request.mockImplementation(async () => Response.json([{ id: PARTNER }]));
});

describe("savePartner", () => {
  it.each(["customer", "supplier", "both"])("adds a %s using the resolved company", async (kind) => {
    expect(await savePartner(COMPANY.id, null, form({ kind }))).toEqual({ ok: true });
    const [write] = request.mock.calls[0];
    expect(write.method).toBe("POST");
    expect(await write.json()).toEqual({ company_id: COMPANY.id, name: "Partner A", nui: "012345678", kind });
    expect(revalidatePath).toHaveBeenCalledWith("/partners");
  });

  it("edits only the selected company's partner and supports a blank NUI", async () => {
    signIn("accountant");
    expect(await savePartner(COMPANY.id, PARTNER, form({ nui: "" }))).toEqual({ ok: true });
    const [write] = request.mock.calls[0];
    const filters = new URL(write.url).searchParams;
    expect(write.method).toBe("PATCH");
    expect(filters.get("company_id")).toBe(`eq.${COMPANY.id}`);
    expect(filters.get("id")).toBe(`eq.${PARTNER}`);
    expect(await write.json()).toEqual({ name: "Partner A", nui: null, kind: "both" });
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([
      ["/partners"], ["/sales"], ["/sales/new"], [`/sales/${PARTNER}`], ["/expenses"],
    ]);
  });

  it.each([null, PARTNER])("validates the name and kind before writing (id %s)", async (partnerId) => {
    expect(await savePartner(COMPANY.id, partnerId, form({ name: " \t " }))).toEqual({ ok: false, code: "name" });
    expect(await savePartner(COMPANY.id, partnerId, form({ name: "N\0UI" }))).toEqual({ ok: false, code: "name" });
    expect(await savePartner(COMPANY.id, partnerId, form({ kind: "unknown" }))).toEqual({ ok: false, code: "kind" });
    expect(request).not.toHaveBeenCalled();
  });

  it("enforces the 500-character name limit before writing", async () => {
    const name = "A".repeat(PARTNER_NAME_LIMIT);
    expect(await savePartner(COMPANY.id, null, form({ name: name + "B" }))).toEqual({ ok: false, code: "nameTooLong" });
    expect(request).not.toHaveBeenCalled();
    expect(await savePartner(COMPANY.id, null, form({ name }))).toEqual({ ok: true });
  });

  it("rejects an invalid NUI on add and a changed invalid NUI on edit", async () => {
    expect(await savePartner(COMPANY.id, null, form({ nui: "12345678" }))).toEqual({ ok: false, code: "nui" });
    expect(request).not.toHaveBeenCalled();
    request.mockResolvedValueOnce(Response.json([{ id: PARTNER, name: "Partner A", kind: "both", nui: "012345678" }]));
    expect(await savePartner(COMPANY.id, PARTNER, form({ nui: "12345678x" }))).toEqual({ ok: false, code: "nui" });
    expect(request.mock.calls.map(([read]) => read.method)).toEqual(["GET"]);
  });

  it("preserves a legacy NUI when it is left as stored", async () => {
    const nui = "LEGACY-ID";
    request.mockResolvedValueOnce(Response.json([{ id: PARTNER, name: "Previous name", kind: "both", nui }]));
    expect(await savePartner(COMPANY.id, PARTNER, form({ nui }))).toEqual({ ok: true });
    expect(await request.mock.calls[1][0].json()).toMatchObject({ nui, name: "Partner A" });
  });

  it.each([null, PARTNER])("denies signed-out and owner mutations (id %s)", async (partnerId) => {
    vi.mocked(resolveCompany).mockResolvedValueOnce({ status: "signedOut" });
    expect(await savePartner(COMPANY.id, partnerId, form())).toEqual({ ok: false, code: "signedOut" });
    signIn("owner");
    expect(await savePartner(COMPANY.id, partnerId, form())).toEqual({ ok: false, code: "unauthorized" });
    expect(request).not.toHaveBeenCalled();
  });

  it("refuses a stale company form and gives no success for a partner outside the active company", async () => {
    expect(await savePartner("company-b", null, form())).toEqual({ ok: false, code: "unauthorized" });
    expect(request).not.toHaveBeenCalled();
    request.mockResolvedValueOnce(Response.json([]));
    expect(await savePartner(COMPANY.id, PARTNER, form())).toEqual({ ok: false, code: "notFound" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([["23505", "duplicateNui"], ["42501", "unauthorized"], ["XX000", "failed"]])(
    "maps database refusal %s to %s",
    async (code, expected) => {
      request.mockResolvedValueOnce(Response.json({ code, message: "Database refused the write" }, { status: 400 }));
      expect(await savePartner(COMPANY.id, null, form())).toEqual({ ok: false, code: expected });
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );
});
