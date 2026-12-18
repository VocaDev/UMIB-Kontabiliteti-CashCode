import { beforeEach, describe, expect, it, vi } from "vitest";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { requestPasswordReset, signIn, signUp } from "./actions";

vi.mock("next/headers", () => ({ headers: vi.fn(), cookies: vi.fn(async () => ({ get: () => undefined })) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/components/shell/preferences", () => ({ BUSINESS_COMPANY_COOKIE: "c", LANG_COOKIE: "l", parseLang: () => "sq" }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("./session", () => ({ siteOrigin: async () => "https://kontix.test", landingFor: async () => "/home" }));

const auth = {
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  resetPasswordForEmail: vi.fn(),
};

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

// A new address per test, because the limiters live for the whole process.
let n = 0;
let ip = "";
beforeEach(() => {
  n += 1;
  ip = `203.0.113.${n}`;
  vi.mocked(headers).mockResolvedValue(new Headers({ "cf-connecting-ip": ip, origin: "https://kontix.test" }) as Awaited<ReturnType<typeof headers>>);
  vi.mocked(createClient).mockResolvedValue({ auth } as unknown as Awaited<ReturnType<typeof createClient>>);
  auth.signInWithPassword.mockReset().mockResolvedValue({ error: { code: "invalid_credentials" } });
  auth.signUp.mockReset().mockResolvedValue({ data: { user: null, session: null }, error: null });
  auth.resetPasswordForEmail.mockReset().mockResolvedValue({ error: null });
});

describe("sign-in limit", () => {
  const wrong = (email: string) => signIn({}, form({ email, password: "wrong-password" }));

  it("refuses the sixth failed try in a minute without asking Supabase", async () => {
    for (let i = 0; i < 5; i++) expect((await wrong("a@example.com")).error).toBe("auth.err.invalid");
    expect((await wrong("a@example.com")).error).toBe("auth.err.rateLimited");
    expect(auth.signInWithPassword).toHaveBeenCalledTimes(5);
  });

  it("counts the email whatever its case and whatever the address", async () => {
    for (let i = 0; i < 5; i++) await wrong(i % 2 ? "B@Example.com" : "b@example.com");
    vi.mocked(headers).mockResolvedValue(new Headers({ "cf-connecting-ip": "198.51.100.9" }) as Awaited<ReturnType<typeof headers>>);
    expect((await wrong("b@EXAMPLE.com")).error).toBe("auth.err.rateLimited");
  });

  it("does not block other emails from the same address", async () => {
    for (let i = 0; i < 5; i++) await wrong("c@example.com");
    expect((await wrong("d@example.com")).error).toBe("auth.err.invalid");
  });
});

describe("sign-up and reset limits", () => {
  it("lets a class of 30 sign up from one address in ten minutes, and refuses the next one", async () => {
    const submit = (i: number) => signUp({}, form({ fullName: "Test User", email: `u${i}@example.com`, password: "a-long-enough-pass-1", accountType: "business" }));
    for (let i = 0; i < 30; i++) expect((await submit(i)).error).not.toBe("auth.err.rateLimited");
    expect((await submit(30)).error).toBe("auth.err.rateLimited");
  });

  it("refuses the fourth reset mail for one email", async () => {
    const submit = () => requestPasswordReset({}, form({ email: "e@example.com" }));
    for (let i = 0; i < 3; i++) expect((await submit()).sentTo).toBe("e@example.com");
    expect((await submit()).error).toBe("auth.err.rateLimited");
    expect(auth.resetPasswordForEmail).toHaveBeenCalledTimes(3);
  });
});
