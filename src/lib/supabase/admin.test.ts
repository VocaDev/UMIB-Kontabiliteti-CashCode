import { afterEach, describe, expect, it, vi } from "vitest";

const inviteUserByEmail = vi.fn<(email: string, options: unknown) => Promise<{ error: { code?: string } | null }>>(
  async () => ({ error: null }));
const createClient = vi.fn<(url: string, key: string, options: unknown) => unknown>(() => ({ auth: { admin: { inviteUserByEmail } } }));
vi.mock("@supabase/supabase-js", () => ({ createClient }));

const { sendInviteEmail } = await import("./admin");
const LINK = `https://kontix.test/ftesa/${"ab".repeat(32)}`;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("sendInviteEmail", () => {
  it("sends nothing without the secret key", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.kontix.invalid");
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    expect(await sendInviteEmail("nora@furra.ks", LINK)).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("sends the Supabase invitation with the link, without keeping a session", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.kontix.invalid");
    vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret");
    expect(await sendInviteEmail("nora@furra.ks", LINK)).toBe(true);
    expect(createClient).toHaveBeenCalledWith("https://db.kontix.invalid", "test-secret",
      { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    expect(inviteUserByEmail).toHaveBeenCalledWith("nora@furra.ks", { redirectTo: LINK });
  });

  it("returns false and logs only the code when Supabase refuses", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.kontix.invalid");
    vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret");
    inviteUserByEmail.mockResolvedValueOnce({ error: { code: "email_exists" } });
    const log = vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect(await sendInviteEmail("nora@furra.ks", LINK)).toBe(false);
    expect(log).toHaveBeenCalledWith("invitation email not sent", "email_exists");
  });
});
