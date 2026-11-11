import { describe, expect, it } from "vitest";
import { parseSignIn } from "./schema";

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

  it("asks for both fields", () => {
    expect(parseSignIn(form({ email: "a@b.co", password: "" }))).toEqual({ ok: false, error: "auth.missing" });
    expect(parseSignIn(form({ password: "x" }))).toEqual({ ok: false, error: "auth.missing" });
    expect(parseSignIn(form({ email: "   ", password: "x" }))).toEqual({ ok: false, error: "auth.missing" });
  });

  it("rejects an email that can't be one", () => {
    for (const email of ["genti", "genti@", "@example.com", "a b@c.de", "a@b"]) {
      expect(parseSignIn(form({ email, password: "x" }))).toEqual({ ok: false, error: "auth.badEmail" });
    }
    expect(parseSignIn(form({ email: `${"a".repeat(250)}@b.co`, password: "x" }))).toEqual({
      ok: false,
      error: "auth.badEmail",
    });
  });

  it("rejects an overlong password without saying which field was wrong", () => {
    expect(parseSignIn(form({ email: "a@b.co", password: "x".repeat(255) }))).toEqual({
      ok: false,
      error: "auth.invalid",
    });
  });
});
