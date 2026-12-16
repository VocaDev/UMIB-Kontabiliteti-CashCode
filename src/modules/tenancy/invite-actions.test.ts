import { beforeEach, describe, expect, it, vi } from "vitest";

// The actions run with a fake session and a fake database: who may do what is tested in
// supabase/tests/database/invitations.test.sql.
const C = "11111111-1111-4111-8111-111111111111";
const INV = "22222222-2222-4222-8222-222222222222";
const TOKEN = "ab".repeat(32);
let signedIn: string | null = "user-1";
type Rpc = (name: string, args: unknown) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
const rpc = vi.fn<Rpc>(async () => ({ data: TOKEN, error: null }));
const sendInviteEmail = vi.fn<(email: string, link: string) => Promise<boolean>>(async () => true);
// What after() gets runs once the response is out: here, when a test calls flush().
let later: (() => Promise<unknown>)[] = [];
const flush = async () => {
  for (const task of later.splice(0)) await task();
};
vi.mock("next/server", () => ({ after: (task: () => Promise<unknown>) => later.push(task) }));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ rpc, auth: { getUser: async () => ({ data: { user: signedIn ? { id: signedIn } : null } }) } }),
}));
vi.mock("../../lib/supabase/admin", () => ({ sendInviteEmail }));
vi.mock("./session", () => ({ siteOrigin: async () => "https://kontix.test" }));

const { acceptInvitation, inviteMember, revokeInvitation } = await import("./invite-actions");

const invite = (email = "nora@furra.ks") => inviteMember({ companyId: C, email, role: "accountant" });
const refused = (message: string, code?: string) => rpc.mockResolvedValueOnce({ data: null, error: { message, code } });

beforeEach(() => {
  signedIn = "user-1";
  later = [];
  vi.clearAllMocks();
});

describe("inviteMember", () => {
  it("makes the invitation, emails the link and returns it to copy", async () => {
    expect(await invite(" Nora@Furra.ks ")).toEqual({ ok: true, data: { link: `https://kontix.test/ftesa/${TOKEN}?si=accountant` } });
    expect(rpc).toHaveBeenCalledWith("invite_user", { p_company_id: C, p_email: "nora@furra.ks", p_role: "accountant" });
    await flush();
    expect(sendInviteEmail).toHaveBeenCalledWith("nora@furra.ks", `https://kontix.test/ftesa/${TOKEN}?si=accountant`);
  });

  it("answers before the email goes, so the response time doesn't show who has an account", async () => {
    expect(await invite("b0@furra.ks")).toMatchObject({ ok: true });
    expect(sendInviteEmail).not.toHaveBeenCalled();
    await flush();
    expect(sendInviteEmail).toHaveBeenCalledTimes(1);
  });

  it("gives the same answer whether the email went, was refused (an existing account) or failed", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const sent = await invite("a0@furra.ks");
    await flush();
    sendInviteEmail.mockResolvedValueOnce(false);
    const refusedEmail = await invite("a1@furra.ks");
    await flush();
    sendInviteEmail.mockRejectedValueOnce(new Error("network"));
    const failed = await invite("a2@furra.ks");
    await flush();
    expect(logged).toHaveBeenCalledExactlyOnceWith("invitation email not sent", "network");
    logged.mockRestore();
    const link = { ok: true, data: { link: `https://kontix.test/ftesa/${TOKEN}?si=accountant` } };
    expect([sent, refusedEmail, failed]).toEqual([link, link, link]);
  });

  it("sends at most 3 emails an hour to the same address, but still makes the invitation", async () => {
    const answers = [];
    for (let i = 0; i < 4; i += 1) answers.push(await invite("pat@furra.ks"));
    expect(new Set(answers.map((answer) => JSON.stringify(answer))).size).toBe(1);
    await flush();
    expect(sendInviteEmail).toHaveBeenCalledTimes(3);
    expect(rpc).toHaveBeenCalledTimes(4);
  });

  it("refuses a bad input before the database, and when nobody is signed in", async () => {
    expect(await inviteMember({ companyId: C, email: "x@y.ks", role: "admin" })).toEqual({ ok: false, code: "invalid" });
    signedIn = null;
    expect(await invite()).toEqual({ ok: false, code: "signedOut" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["KX006", undefined, "notAllowed"],
    ["KX010", undefined, "alreadyMember"],
    ["KX019", undefined, "tooMany"],
    ["KX023", undefined, "hourLimit"],
    ["invalid email", "22023", "invalid"],
    ["KX018", undefined, "failed"],
    ["connection reset", "08006", "failed"],
  ])("maps %s to %s", async (message, code, expected) => {
    refused(message, code);
    expect(await invite()).toEqual({ ok: false, code: expected });
    await flush();
    expect(sendInviteEmail).not.toHaveBeenCalled();
  });
});

describe("acceptInvitation", () => {
  it("joins the company of the link", async () => {
    rpc.mockResolvedValueOnce({ data: C, error: null });
    expect(await acceptInvitation(TOKEN)).toEqual({ ok: true, data: { companyId: C } });
    expect(rpc).toHaveBeenCalledWith("accept_invitation", { p_token: TOKEN });
  });

  it("calls a link that isn't a token invalid, without the database", async () => {
    expect(await acceptInvitation("../kycu")).toEqual({ ok: false, code: "linkInvalid" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["KX018", "linkInvalid"],
    ["KX006", "wrongEmail"],
    ["KX010", "alreadyJoined"],
    ["KX019", "failed"],
  ])("maps %s to %s", async (message, expected) => {
    refused(message);
    expect(await acceptInvitation(TOKEN)).toEqual({ ok: false, code: expected });
  });
});

describe("revokeInvitation", () => {
  it("revokes by id", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await revokeInvitation(INV)).toEqual({ ok: true, data: null });
    expect(rpc).toHaveBeenCalledWith("revoke_invitation", { p_invitation_id: INV });
  });

  it("refuses an id that isn't a UUID, and maps the database's codes", async () => {
    expect(await revokeInvitation("INV_1")).toEqual({ ok: false, code: "invalid" });
    refused("KX006");
    expect(await revokeInvitation(INV)).toEqual({ ok: false, code: "notAllowed" });
    refused("KX010");
    expect(await revokeInvitation(INV)).toEqual({ ok: false, code: "notOpen" });
  });

  it("turns an unexpected error into failed", async () => {
    rpc.mockRejectedValueOnce(new Error("boom"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect(await revokeInvitation(INV)).toEqual({ ok: false, code: "failed" });
  });
});
