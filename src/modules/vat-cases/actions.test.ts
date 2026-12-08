import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import { fromCaseError, VAT_CASE_ERROR_CODES, vatCaseErrorKey } from "./errors";
import { parseVatCase, parseVatCasePost } from "./schema";

// The actions run with a fake session and a fake database: what the database refuses, and who may do what, is
// tested in supabase/tests/database/vat_case_preview.test.sql and post_vat_case.test.sql.
const C = "11111111-1111-4111-8111-111111111111";
const REQUEST = "22222222-2222-4222-8222-222222222222";
const ENTRY = "33333333-3333-4333-8333-333333333333";
const A6830 = "44444444-4444-4444-8444-444444446830";
const A4020 = "44444444-4444-4444-8444-444444444020";
const A2610 = "44444444-4444-4444-8444-444444442610";
let signedIn = true;
type Reply = { data: unknown; error: { code?: string; message?: string } | null };
let reply: Reply = { data: ENTRY, error: null };
const rpc = vi.fn<(name: string, args: unknown) => Promise<Reply>>(async () => reply);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ rpc, auth: { getUser: async () => ({ data: { user: signedIn ? { id: "u1" } : null } }) } }),
}));

const { postVatCase, previewVatCase } = await import("./actions");
const { revalidatePath } = await import("next/cache");

// 1,000.00 of ads from Meta, typed as a person would.
const meta = {
  companyId: C, vatCode: "rc_services_abroad", entryDate: "2026-10-15", documentNo: " FB-2026-10 ",
  partnerName: " Meta Platforms Ireland ", partnerNui: "", reason: "", amount: "1 000,00",
  accountId: A6830, counterAccountId: A4020, vatPaidFromId: "",
};
const metaArgs = {
  p_company_id: C, p_vat_code: "rc_services_abroad", p_entry_date: "2026-10-15", p_document_no: "FB-2026-10",
  p_partner_name: "Meta Platforms Ireland", p_partner_nui: null, p_reason: null, p_amount: "1000.00",
  p_account_id: A6830, p_counter_account_id: A4020, p_vat_paid_from_id: null,
};
const imported = { ...meta, vatCode: "in_import_18", documentNo: "2026/MIT/04417", vatPaidFromId: A2610 };
const exported = { ...meta, vatCode: "out_export", reason: " Eksport në Shqipëri " };

beforeEach(() => {
  signedIn = true;
  reply = { data: ENTRY, error: null };
  vi.clearAllMocks();
});

describe("the case input", () => {
  it("trims the text and reads the amount as the person typed it", () => {
    expect(parseVatCase(meta)).toEqual({ ok: true, data: {
      companyId: C, vatCode: "rc_services_abroad", entryDate: "2026-10-15", documentNo: "FB-2026-10",
      partnerName: "Meta Platforms Ireland", partnerNui: null, reason: null, amount: "1000.00",
      accountId: A6830, counterAccountId: A4020, vatPaidFromId: null,
    } });
  });

  it("takes the account the import VAT was paid from, and a sale's reason and buyer NUI", () => {
    expect(parseVatCase(imported)).toMatchObject({ ok: true, data: { vatCode: "in_import_18", vatPaidFromId: A2610 } });
    expect(parseVatCase({ ...exported, partnerNui: " 811234567 " }))
      .toMatchObject({ ok: true, data: { reason: "Eksport në Shqipëri", partnerNui: "811234567" } });
  });

  it.each([
    ["a domestic VAT code", { ...meta, vatCode: "in_18" }],
    ["no document number", { ...meta, documentNo: "  " }],
    ["no partner", { ...meta, partnerName: "" }],
    ["a zero amount", { ...meta, amount: "0" }],
    ["an ambiguous amount", { ...meta, amount: "1.234" }],
    ["a date that doesn't exist", { ...meta, entryDate: "2026-02-30" }],
    ["the same account twice", { ...meta, counterAccountId: A6830 }],
    ["an account id that isn't a UUID", { ...meta, accountId: "6830" }],
    ["a company id that isn't a UUID", { ...meta, companyId: "COMP_02" }],
    ["a Kosovo NUI on a purchase from abroad", { ...meta, partnerNui: "811234567" }],
    ["a NUI that isn't 9 digits", { ...exported, partnerNui: "81123" }],
    ["a sale without VAT with no reason", { ...exported, reason: " " }],
    ["a reason longer than 300", { ...exported, reason: "x".repeat(301) }],
    ["an import without the account its VAT was paid from", { ...imported, vatPaidFromId: "" }],
    ["a service with one", { ...meta, vatPaidFromId: A2610 }],
    ["an import paying its VAT from the supplier's account", { ...imported, vatPaidFromId: A4020 }],
  ])("refuses %s", (_name, input) => {
    expect(parseVatCase(input)).toEqual({ ok: false, code: "invalid" });
  });

  it("needs the request id to post", () => {
    expect(parseVatCasePost({ ...meta, requestId: REQUEST })).toMatchObject({ ok: true, data: { requestId: REQUEST } });
    expect(parseVatCasePost(meta)).toEqual({ ok: false, code: "invalid" });
  });
});

describe("previewVatCase", () => {
  it("calls vat_case_preview and reads the entry it built", async () => {
    reply = { data: {
      kind: "reverse_charge", vat_code: "rc_services_abroad", atk_box: "LSH 28, LB 65", rate: "18.00", base: "1000.00",
      vat: "180.00", entry_date: "2026-10-15", description: "Shërbim nga jashtë · Meta Platforms Ireland · FB-2026-10",
      lines: [{ account_id: A6830, code: "6830", name_sq: "Reklamimi", name_en: null, debit: "1000.00", credit: "0.00",
        vat_role: "base" }],
    }, error: null };
    expect(await previewVatCase(meta)).toEqual({ ok: true, data: {
      kind: "reverse_charge", vatCode: "rc_services_abroad", atkBox: "LSH 28, LB 65", rate: "18.00", base: "1000.00",
      vat: "180.00", entryDate: "2026-10-15", description: "Shërbim nga jashtë · Meta Platforms Ireland · FB-2026-10",
      lines: [{ accountId: A6830, code: "6830", nameSq: "Reklamimi", nameEn: "Reklamimi", debit: "1000.00", credit: "0.00",
        vatRole: "base" }],
    } });
    expect(rpc).toHaveBeenCalledWith("vat_case_preview", metaArgs);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("checks the input before the database", async () => {
    expect(await previewVatCase({ ...meta, amount: "0" })).toEqual({ ok: false, code: "invalid" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("says what the database refused", async () => {
    reply = { data: null, error: { code: "P0001", message: "KX020" } };
    expect(await previewVatCase(meta)).toEqual({ ok: false, code: "askAccountant" });
  });
});

describe("postVatCase", () => {
  it("posts with the request id and refreshes the page", async () => {
    expect(await postVatCase({ ...imported, requestId: REQUEST })).toEqual({ ok: true, data: { entryId: ENTRY } });
    expect(rpc).toHaveBeenCalledWith("post_vat_case", {
      ...metaArgs, p_vat_code: "in_import_18", p_document_no: "2026/MIT/04417", p_vat_paid_from_id: A2610,
      p_request_id: REQUEST,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/vat-special-cases");
  });

  it("refuses a case without a request id before the database", async () => {
    expect(await postVatCase(meta)).toEqual({ ok: false, code: "invalid" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("works only signed in", async () => {
    signedIn = false;
    expect(await postVatCase({ ...meta, requestId: REQUEST })).toEqual({ ok: false, code: "signedOut" });
    expect(await previewVatCase(meta)).toEqual({ ok: false, code: "signedOut" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("turns an unexpected error into failed", async () => {
    rpc.mockRejectedValueOnce(new Error("network"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await postVatCase({ ...meta, requestId: REQUEST })).toEqual({ ok: false, code: "failed" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("the error codes", () => {
  it.each([
    ["KX003", "wrongAccount"], ["KX004", "sealed"], ["KX005", "noPeriod"], ["KX006", "notAllowed"],
    ["KX007", "badAmount"], ["KX010", "alreadyPosted"], ["KX013", "vatFiled"], ["KX020", "askAccountant"],
    ["KX021", "invalid"], ["KX001", "failed"],
  ])("%s is %s", (code, expected) => {
    expect(fromCaseError({ message: code })).toBe(expected);
  });

  it("are failed with no code at all", () => {
    expect(fromCaseError(null)).toBe("failed");
  });

  it("each have a message in Albanian and in English", () => {
    for (const code of VAT_CASE_ERROR_CODES) {
      expect((sq as Record<string, string>)[vatCaseErrorKey(code)]).toBeTruthy();
      expect((en as Record<string, string>)[vatCaseErrorKey(code)]).toBeTruthy();
    }
  });
});
