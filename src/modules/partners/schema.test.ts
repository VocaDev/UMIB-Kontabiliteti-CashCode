import { describe, expect, it } from "vitest";
import { PARTNER_KINDS, PARTNER_NAME_LIMIT, isPartnerId, parsePartner, partnerKindKey } from "./schema";

function form(values: Record<string, string> = {}, drop: string[] = []) {
  const input = new FormData();
  for (const [key, value] of Object.entries({ name: "Furra A", nui: "123456789", kind: "customer", ...values })) {
    if (!drop.includes(key)) input.set(key, value);
  }
  return input;
}

describe("parsePartner", () => {
  it("returns ok for default form", () => {
    const result = parsePartner(form());
    expect(result).toEqual({ ok: true, data: { name: "Furra A", nui: "123456789", kind: "customer" } });
  });

  it("trims name and nui whitespace", () => {
    const result = parsePartner(form({ name: "  Furra A  ", nui: "123 456 789" }));
    expect(result).toEqual({ ok: true, data: { name: "Furra A", nui: "123456789", kind: "customer" } });
  });

  it("accepts all PARTNER_KINDS", () => {
    PARTNER_KINDS.forEach((kind) => {
      const result = parsePartner(form({ kind }));
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.kind).toBe(kind);
      }
    });
  });

  it("stores missing or blank NUI as null", () => {
    [form({}, ["nui"]), form({ nui: "" }), form({ nui: "   " })].forEach((frm) => {
      const result = parsePartner(frm);
      expect(result).toEqual({ ok: true, data: { name: "Furra A", nui: null, kind: "customer" } });
    });
  });

  it("rejects invalid NUI values", () => {
    ["12345678", "1234567890", "12345678a", "123-456-789"].forEach((nui) => {
      const result = parsePartner(form({ nui }));
      expect(result).toEqual({ ok: false, code: "nui" });
    });
  });

  it("rejects bad name values", () => {
    [form({}, ["name"]), form({ name: "" }), form({ name: "   " }), form({ name: "A\u0000B" })].forEach((frm) => {
      const result = parsePartner(frm);
      expect(result).toEqual({ ok: false, code: "name" });
    });
  });

  it("validates name length", () => {
    expect(PARTNER_NAME_LIMIT).toBe(500);
    const okNames = ["a".repeat(500), ` ${"a".repeat(500)} `];
    okNames.forEach((name) => {
      const result = parsePartner(form({ name }));
      expect(result.ok).toBe(true);
    });
    const bad = "a".repeat(501);
    const result = parsePartner(form({ name: bad }));
    expect(result).toEqual({ ok: false, code: "nameTooLong" });
  });

  it("rejects bad kind values", () => {
    [form({ kind: "vendor" }), form({ kind: "" }), form({}, ["kind"])].forEach((frm) => {
      const result = parsePartner(frm);
      expect(result).toEqual({ ok: false, code: "kind" });
    });
  });

  it("first problem wins in order name, NUI, kind", () => {
    const r1 = parsePartner(form({ name: "", nui: "1", kind: "x" }));
    expect(r1).toEqual({ ok: false, code: "name" });
    const r2 = parsePartner(form({ nui: "1", kind: "x" }));
    expect(r2).toEqual({ ok: false, code: "nui" });
  });

  it("rejects NUI file input", () => {
    const withFile = form({}, ["nui"]);
    withFile.set("nui", new File(["1"], "nui.txt"));
    const result = parsePartner(withFile);
    expect(result).toEqual({ ok: false, code: "nui" });
  });

  it("preserves legacy NUI when unchanged", () => {
    const cases = [
      { input: { nui: "12-34" }, stored: "12-34", ok: true, resultNui: "12-34" },
      { input: { nui: "12-34" }, stored: null, ok: false, code: "nui" },
      { input: { nui: "999" }, stored: "12-34", ok: false, code: "nui" },
      { input: { nui: "987654321" }, stored: "12-34", ok: true, resultNui: "987654321" },
      { input: { nui: " 123456789 " }, stored: "123456789", ok: true, resultNui: "123456789" }
    ];
    cases.forEach(({ input, stored, ok, code, resultNui }) => {
      const frm = form(input);
      const res = parsePartner(frm, stored);
      if (ok) {
        expect(res).toEqual({ ok: true, data: { name: "Furra A", nui: resultNui, kind: "customer" } });
      } else {
        expect(res).toEqual({ ok: false, code });
      }
    });
  });
});

describe("isPartnerId", () => {
  it("validates correct UUIDs", () => {
    expect(isPartnerId("11111111-1111-4111-8111-111111111111")).toBe(true);
    expect(isPartnerId("AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE")).toBe(true);
  });

  it("rejects invalid UUIDs", () => {
    ["", "not-a-uuid", "11111111-1111-4111-8111-11111111111g", "11111111-1111-4111-8111-1111111111111", " 11111111-1111-4111-8111-111111111111"].forEach((id) => {
      expect(isPartnerId(id)).toBe(false);
    });
  });
});

describe("partnerKindKey", () => {
  it("maps kind to key", () => {
    expect(partnerKindKey("customer")).toBe("business.partner.customer");
    expect(partnerKindKey("supplier")).toBe("business.partner.supplier");
    expect(partnerKindKey("both")).toBe("data.partnerBoth");
  });
});

describe("the VAT number", () => {
  const withVat = (value: string) => { const input = form(); input.set("vatNumber", value); return parsePartner(input); };
  it("keeps 9 digits, empties the field, and refuses anything else", () => {
    expect(withVat("330 123 456")).toMatchObject({ ok: true, data: { vat_number: "330123456" } });
    expect(withVat("")).toMatchObject({ ok: true, data: { vat_number: null } });
    expect(withVat("33012345")).toEqual({ ok: false, code: "vatNumber" });
  });
});
