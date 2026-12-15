import { beforeEach, describe, expect, it, vi } from "vitest";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { requestPasswordReset, resendEmail, signUp } from "./actions";

// The public forms must not show which emails have an account (#327).
vi.mock("next/headers", () => ({ headers: vi.fn(), cookies: vi.fn(async () => ({ get: () => undefined })) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/components/shell/preferences", () => ({ BUSINESS_COMPANY_COOKIE: "c", LANG_COOKIE: "l", parseLang: () => "sq" }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("./session", () => ({ siteOrigin: async () => "https://kontix.test", landingFor: async () => "/home" }));

const auth = { signUp: vi.fn(), resend: vi.fn(), resetPasswordForEmail: vi.fn() };
const EMAIL = "someone@example.com";

function submit() {
  const form = new FormData();
  for (const [name, value] of Object.entries({ fullName: "Test User", email: EMAIL, password: "a-long-enough-pass-1", accountType: "business" })) form.set(name, value);
  return signUp({}, form);
}

const refused = (code: string, message = code) => ({ data: { user: null, session: null }, error: { code, message } });
// The two messages Supabase Auth gives with the same code.
const perAddress = refused("over_email_send_rate_limit", "For security purposes, you can only request this after 42 seconds.");
const wholeProject = refused("over_email_send_rate_limit", "email rate limit exceeded");

let n = 0;
beforeEach(() => {
  n += 1;
  // A new address per test, because the limiters live for the whole process.
  vi.mocked(headers).mockResolvedValue(new Headers({ "cf-connecting-ip": `198.51.100.${n}` }) as Awaited<ReturnType<typeof headers>>);
  vi.mocked(createClient).mockResolvedValue({ auth } as unknown as Awaited<ReturnType<typeof createClient>>);
});

describe("sign-up with an email that already has an account", () => {
  it.each([
    ["a confirmed account (Supabase's stand-in user)", { data: { user: { id: "x", identities: [] }, session: null }, error: null }],
    ["an account, with email confirmation off", refused("user_already_exists")],
    ["an account, by the older code", refused("email_exists")],
    ["an unconfirmed account that was mailed a moment ago", perAddress],
  ])("answers the same as a new email for %s", async (_name, existing) => {
    auth.signUp.mockResolvedValue({ data: { user: { id: "y", identities: [{ id: "y" }] }, session: null }, error: null });
    const fresh = await submit();
    auth.signUp.mockResolvedValue(existing);
    expect(await submit()).toEqual(fresh);
    expect(fresh).toEqual({ sentTo: EMAIL });
  });

  it("still says when the project can send no more mail, because nothing was sent", async () => {
    auth.signUp.mockResolvedValue(wholeProject);
    expect((await submit()).error).toBe("auth.err.rateLimited");
  });
});

describe("asking for a mail again", () => {
  it("keeps the invitation link of a sign-up, and never an address outside the app", async () => {
    auth.resend.mockResolvedValue({ error: null });
    const link = `/ftesa/${"ab".repeat(32)}?si=owner`;
    await resendEmail("signup", "invited@example.com", link);
    expect(auth.resend.mock.lastCall?.[0].options.emailRedirectTo).toBe(`https://kontix.test/auth/confirm?next=${encodeURIComponent(link)}`);
    await resendEmail("signup", "invited2@example.com", "//evil.example");
    expect(auth.resend.mock.lastCall?.[0].options.emailRedirectTo).toBe("https://kontix.test/auth/confirm");
  });

  it("answers the same for an address that was mailed a moment ago and for one without an account", async () => {
    const reset = new FormData();
    reset.set("email", "reset@example.com");
    for (const answer of [{ error: null }, { error: perAddress.error }]) {
      auth.resend.mockResolvedValue(answer);
      auth.resetPasswordForEmail.mockResolvedValue(answer);
      expect(await resendEmail("signup", "resend@example.com")).toEqual({ ok: true });
      expect(await requestPasswordReset({}, reset)).toEqual({ sentTo: "reset@example.com" });
    }
  });
});
