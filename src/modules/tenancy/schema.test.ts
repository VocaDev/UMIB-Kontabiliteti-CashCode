import { describe, expect, it } from "vitest";
import { parseAccountType, parseCompany, parseForgot, parseReset, parseSignIn, parseSignUp, startMonth, startMonths } from "./schema";

const form = (values: Record<string, string>) => new Map(Object.entries(values));

describe("parseSignIn", () => {
  it("accepts an email and a password, and normalises the email", () => {
    expect(parseSignIn(form({ email: "  Genti@Example.com ", password: "s3cret pass" }))).toEqual({
      ok: true,
      data: { email: "genti@example.com", password: "s3cret pass" },
    });
  });

  it("keeps the password exactly as typed", () => {
    const result = parseSignIn(form({ email: "a@b.co", password: "  spaces  " }));
    expect(result.ok && result.data.password).toBe("  spaces  ");
  });

  it("names every missing field", () => {
    expect(parseSignIn(form({}))).toEqual({
      ok: false,
      fields: { email: "auth.err.emailMissing", password: "auth.err.passwordMissing" },
    });
    expect(parseSignIn(form({ email: "   ", password: "x" }))).toEqual({
      ok: false,
      fields: { email: "auth.err.emailMissing" },
    });
  });

  it("rejects an email that can't be one", () => {
    for (const email of ["genti", "genti@", "@example.com", "a b@c.de", "a@b", `${"a".repeat(250)}@b.co`]) {
      expect(parseSignIn(form({ email, password: "x" }))).toEqual({ ok: false, fields: { email: "auth.err.badEmail" } });
    }
  });

  it("doesn't judge the length of an existing password", () => {
    expect(parseSignIn(form({ email: "a@b.co", password: "x" })).ok).toBe(true);
  });
});

describe("parseSignUp", () => {
  const valid = { fullName: "  Arta   Krasniqi ", email: "Arta@Example.com", password: "long enough", accountType: "accountant" };

  it("accepts a full form and tidies the name and email", () => {
    expect(parseSignUp(form(valid))).toEqual({
      ok: true,
      data: { fullName: "Arta Krasniqi", email: "arta@example.com", password: "long enough", accountType: "accountant" },
    });
    expect(parseSignUp(form({ ...valid, accountType: "business" }))).toMatchObject({ ok: true, data: { accountType: "business" } });
  });

  it("names every wrong field at once", () => {
    expect(parseSignUp(form({ fullName: " ", email: "nope", password: "short", accountType: "" }))).toEqual({
      ok: false,
      fields: {
        fullName: "auth.err.nameMissing",
        email: "auth.err.badEmail",
        password: "auth.err.passwordShort",
        accountType: "auth.err.modeMissing",
      },
    });
  });

  it("accepts only the two account types", () => {
    for (const accountType of ["admin", "owner", "Accountant", "firm"]) {
      expect(parseSignUp(form({ ...valid, accountType }))).toEqual({ ok: false, fields: { accountType: "auth.err.modeMissing" } });
    }
  });

  it("checks the password length in bytes, as bcrypt does", () => {
    expect(parseSignUp(form({ ...valid, password: "1234567" }))).toMatchObject({ fields: { password: "auth.err.passwordShort" } });
    expect(parseSignUp(form({ ...valid, password: "12345678" })).ok).toBe(true);
    expect(parseSignUp(form({ ...valid, password: "x".repeat(72) })).ok).toBe(true);
    expect(parseSignUp(form({ ...valid, password: "x".repeat(73) }))).toMatchObject({ fields: { password: "auth.err.passwordLong" } });
    // "ë" is two bytes in UTF-8: 37 of them are 74 bytes.
    expect(parseSignUp(form({ ...valid, password: "ë".repeat(37) }))).toMatchObject({ fields: { password: "auth.err.passwordLong" } });
  });

  it("rejects an overlong name", () => {
    expect(parseSignUp(form({ ...valid, fullName: "a".repeat(121) }))).toEqual({ ok: false, fields: { fullName: "auth.err.nameLong" } });
  });
});

describe("parseForgot", () => {
  it("needs a valid email", () => {
    expect(parseForgot(form({ email: " A@B.co " }))).toEqual({ ok: true, data: { email: "a@b.co" } });
    expect(parseForgot(form({}))).toEqual({ ok: false, fields: { email: "auth.err.emailMissing" } });
    expect(parseForgot(form({ email: "a@" }))).toEqual({ ok: false, fields: { email: "auth.err.badEmail" } });
  });
});

describe("parseReset", () => {
  it("needs a long enough password, typed the same twice", () => {
    expect(parseReset(form({ password: "new password", confirm: "new password" }))).toEqual({ ok: true, data: { password: "new password" } });
    expect(parseReset(form({ password: "new password", confirm: "new passwort" }))).toEqual({
      ok: false,
      fields: { confirm: "auth.err.passwordsDiffer" },
    });
    expect(parseReset(form({ password: "short", confirm: "short" }))).toEqual({ ok: false, fields: { password: "auth.err.passwordShort" } });
    expect(parseReset(form({}))).toEqual({ ok: false, fields: { password: "auth.err.passwordMissing" } });
  });
});

describe("parseAccountType", () => {
  it("knows only accountant and business", () => {
    expect(parseAccountType("accountant")).toBe("accountant");
    expect(parseAccountType("business")).toBe("business");
    expect(parseAccountType("admin")).toBeUndefined();
    expect(parseAccountType(null)).toBeUndefined();
  });
});

describe("parseCompany", () => {
  const valid = { name: "  Furra   Dardania ", nui: "811 234 567", businessKind: "trade", vatRegistered: "yes" };

  it("accepts the four answers, tidies the name and drops the spaces in the NUI", () => {
    expect(parseCompany(form(valid))).toEqual({
      ok: true,
      data: { name: "Furra Dardania", nui: "811234567", businessKind: "trade", vatRegistered: true },
    });
    expect(parseCompany(form({ ...valid, vatRegistered: "no" }))).toMatchObject({ ok: true, data: { vatRegistered: false } });
  });

  it("names every missing answer at once", () => {
    expect(parseCompany(form({}))).toEqual({
      ok: false,
      fields: {
        name: "company.err.nameMissing",
        nui: "company.err.nuiMissing",
        businessKind: "company.err.kindMissing",
        vatRegistered: "company.err.vatMissing",
      },
    });
  });

  it("accepts only a 9-digit NUI", () => {
    for (const nui of ["81123456", "8112345678", "81123456A", "811-234-567", "８１１２３４５６７"]) {
      expect(parseCompany(form({ ...valid, nui }))).toEqual({ ok: false, fields: { nui: "company.err.badNui" } });
    }
  });

  it("accepts only the listed kinds and a plain yes or no", () => {
    expect(parseCompany(form({ ...valid, businessKind: "bank" }))).toEqual({ ok: false, fields: { businessKind: "company.err.kindMissing" } });
    expect(parseCompany(form({ ...valid, vatRegistered: "true" }))).toEqual({ ok: false, fields: { vatRegistered: "company.err.vatMissing" } });
  });

  it("rejects an overlong name", () => {
    expect(parseCompany(form({ ...valid, name: "a".repeat(161) }))).toEqual({ ok: false, fields: { name: "company.err.nameLong" } });
  });
});

describe("the month a new company's books start in", () => {
  it("offers this month and the 11 before it, over the new year", () => {
    const months = startMonths("2027-01-05");
    expect(months).toHaveLength(12);
    expect(months.slice(0, 3)).toEqual(["2027-01", "2026-12", "2026-11"]);
    expect(months.at(-1)).toBe("2026-02");
  });

  it("takes only a month from that list", () => {
    const form = (startMonthValue: string | null) => ({ get: () => startMonthValue });
    expect(startMonth(form("2026-10"), "2027-01-05")).toBe("2026-10");
    for (const other of [null, "", "2027-02", "2026-01", "2026-13", "'; drop"]) expect(startMonth(form(other), "2027-01-05")).toBe("2027-01");
  });
});
