import { describe, expect, it } from "vitest";
import { parseAccountType, parseForgot, parseReset, parseSignIn, parseSignUp } from "./schema";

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
