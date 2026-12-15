import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import {
  INVITE_ERROR_CODES, fromInviteError, inviteAccountType, inviteErrorKey, inviteLink, parseId, parseInvite, parseToken,
} from "./invitations";

const C = "11111111-1111-4111-8111-111111111111";
const TOKEN = "ab".repeat(32);

describe("parseInvite", () => {
  it("trims the email and puts it in lower case", () => {
    expect(parseInvite({ companyId: C, email: "  Nora@Furra.KS ", role: "accountant" }))
      .toEqual({ ok: true, data: { companyId: C, email: "nora@furra.ks", role: "accountant" } });
  });

  it.each([
    ["an admin", { companyId: C, email: "a@b.ks", role: "admin" }],
    ["no role", { companyId: C, email: "a@b.ks" }],
    ["a company id that isn't a UUID", { companyId: "COMP_02", email: "a@b.ks", role: "owner" }],
    ["an email without @", { companyId: C, email: "nora.furra.ks", role: "owner" }],
    ["an email with a space", { companyId: C, email: "no ra@furra.ks", role: "owner" }],
    ["an email longer than 254", { companyId: C, email: `${"a".repeat(250)}@b.ks`, role: "owner" }],
    ["nothing", undefined],
  ])("refuses %s", (_name, input) => {
    expect(parseInvite(input)).toEqual({ ok: false, code: "invalid" });
  });
});

describe("tokens, ids and the link", () => {
  it("accepts only a 64-character hex token and a UUID", () => {
    expect(parseToken(TOKEN)).toBe(TOKEN);
    expect(parseToken(TOKEN.toUpperCase())).toBeNull();
    expect(parseToken(`${TOKEN}0`)).toBeNull();
    expect(parseToken(42)).toBeNull();
    expect(parseId(C)).toBe(C);
    expect(parseId("1; drop table")).toBeNull();
  });

  it("builds the link to the accept page", () => {
    expect(inviteLink("https://kontix.app", TOKEN)).toBe(`https://kontix.app/ftesa/${TOKEN}`);
    expect(inviteLink("https://kontix.app", TOKEN, "owner")).toBe(`https://kontix.app/ftesa/${TOKEN}?si=owner`);
  });
});

describe("inviteAccountType", () => {
  it("presets the account type from the link's role, and only from a real invitation path", () => {
    expect(inviteAccountType(`/ftesa/${TOKEN}?si=owner`)).toBe("business");
    expect(inviteAccountType(`/ftesa/${TOKEN}?si=accountant`)).toBe("accountant");
    expect(inviteAccountType(`/ftesa/${TOKEN}?si=admin`)).toBeUndefined();
    expect(inviteAccountType(`/ftesa/${TOKEN}`)).toBeUndefined();
    expect(inviteAccountType(`/ftesa/short?si=owner`)).toBeUndefined();
    expect(inviteAccountType(`/other/${TOKEN}?si=owner`)).toBeUndefined();
    expect(inviteAccountType(undefined)).toBeUndefined();
  });
});

describe("fromInviteError", () => {
  const codes = { KX006: "notAllowed", KX019: "tooMany" } as const;
  it("maps the action's KX codes, a bad email, and anything else to failed", () => {
    expect(fromInviteError({ message: "KX006" }, codes)).toBe("notAllowed");
    expect(fromInviteError({ message: "KX019" }, codes)).toBe("tooMany");
    expect(fromInviteError({ code: "22023", message: "invalid email" }, codes)).toBe("invalid");
    expect(fromInviteError({ message: "KX010" }, codes)).toBe("failed");
    expect(fromInviteError({ message: "KX0190" }, codes)).toBe("failed");
    expect(fromInviteError(null, codes)).toBe("failed");
  });

  it("has a message for every code, in Albanian and in English", () => {
    for (const code of INVITE_ERROR_CODES) {
      const key = inviteErrorKey(code);
      expect((sq as Record<string, string>)[key], key).toBeTruthy();
      expect((en as Record<string, string>)[key], key).toBeTruthy();
    }
  });
});
