import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { resolveCompany } from "../tenancy/queries";
import { savePartner, saveSupplierNui } from "./actions";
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

describe("saveSupplierNui (#236)", () => {
  const ENTRY = "bb1b2c3d-abcd-4eff-8010-123456789abc";
  /** The entry's line, then the answer of the update. */
  const answers = (update: Response) => request.mockImplementation(async (call) =>
    call.method === "GET" ? Response.json([{ partner_id: PARTNER }]) : update);

  it("fills in the empty NUI of the entry's supplier, inside the open company", async () => {
    answers(Response.json([{ id: PARTNER }]));
    expect(await saveSupplierNui(ENTRY, " 810 000 001 ")).toEqual({ ok: true });
    const [read, write] = request.mock.calls.map(([call]) => call);
    const line = new URL(read.url).searchParams;
    expect([line.get("company_id"), line.get("entry_id"), line.get("partner_id")]).toEqual([`eq.${COMPANY.id}`, `eq.${ENTRY}`, "not.is.null"]);
    const filters = new URL(write.url).searchParams;
    expect(write.method).toBe("PATCH");
    expect([filters.get("company_id"), filters.get("id")]).toEqual([`eq.${COMPANY.id}`, `eq.${PARTNER}`]);
    // A NUI that is already there is never replaced from here.
    expect(filters.get("or")).toBe("(nui.is.null,nui.eq.)");
    expect(await write.json()).toEqual({ nui: "810000001" });
    for (const path of ["/vat", "/periods", "/month"]) expect(revalidatePath).toHaveBeenCalledWith(path);
  });

  it("refuses a bad NUI, a bad entry and the owner without writing", async () => {
    for (const nui of ["", "12345678", "1234567890", "81000000a", null]) {
      expect(await saveSupplierNui(ENTRY, nui)).toEqual({ ok: false, code: "nui" });
    }
    expect(await saveSupplierNui("entry", "810000001")).toEqual({ ok: false, code: "notFound" });
    signIn("owner");
    expect(await saveSupplierNui(ENTRY, "810000001")).toEqual({ ok: false, code: "unauthorized" });
    expect(request).not.toHaveBeenCalled();
  });

  it("reports an entry of another company, a supplier that already has a NUI and a NUI in use", async () => {
    request.mockImplementation(async () => Response.json([]));
    expect(await saveSupplierNui(ENTRY, "810000001")).toEqual({ ok: false, code: "notFound" });
    expect(request).toHaveBeenCalledTimes(1);
    answers(Response.json([]));
    expect(await saveSupplierNui(ENTRY, "810000001")).toEqual({ ok: false, code: "notFound" });
    answers(Response.json({ code: "23505", message: "duplicate" }, { status: 409 }));
    expect(await saveSupplierNui(ENTRY, "810000001")).toEqual({ ok: false, code: "duplicateNui" });
  });
});
