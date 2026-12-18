// The accept page of an invitation (#234): the preview, and the accept-and-open action.
import { beforeEach, describe, expect, it, vi } from "vitest";

const TOKEN = "ab".repeat(32);
const COMPANY = "11111111-1111-4111-8111-111111111111";
type Reply = { data: unknown; error: { code?: string; message?: string } | null };
const rpc = vi.fn<(name: string, args: Record<string, unknown>) => Promise<Reply>>();
const set = vi.fn();
let role: string | null = "owner";
const acceptInvitation = vi.fn();
const landingFor = vi.fn(async () => "/summary");
const signOut = vi.fn(async () => ({ error: null }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`to ${path}`); } }));
vi.mock("next/headers", () => ({ cookies: async () => ({ set }) }));
vi.mock("../../components/shell/preferences", () => ({ BUSINESS_COMPANY_COOKIE: "kontix-business-company", CLIENT_COOKIE: "kontix-client" }));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }), signOut },
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: role ? { role } : null }) }) }) }) }),
  }),
}));
vi.mock("./invite-actions", () => ({ acceptInvitation }));
vi.mock("./session", () => ({ landingFor }));

const { previewInvitation } = await import("./accept");
const { acceptAndOpen, signOutToInvitation } = await import("./accept-actions");

beforeEach(() => {
  vi.clearAllMocks();
  role = "owner";
});

describe("previewInvitation", () => {
  it("asks the database with a valid token and returns the company and the role", async () => {
    rpc.mockResolvedValue({ data: [{ company_name: "Furra Dardania", role: "accountant" }], error: null });
    expect(await previewInvitation({ rpc }, TOKEN)).toEqual({ ok: true, companyName: "Furra Dardania", role: "accountant" });
    expect(rpc).toHaveBeenCalledWith("invitation_preview", { p_token: TOKEN });
  });

  it("refuses a token that isn't 64 hex characters without calling the database", async () => {
    expect(await previewInvitation({ rpc }, "nope")).toEqual({ ok: false, code: "linkInvalid" });
    expect(await previewInvitation({ rpc }, undefined)).toEqual({ ok: false, code: "linkInvalid" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("maps KX018 to an invalid link, KX006 to a wrong email, and anything else to failed", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "KX018" } });
    expect(await previewInvitation({ rpc }, TOKEN)).toEqual({ ok: false, code: "linkInvalid" });
    rpc.mockResolvedValueOnce({ data: null, error: { message: "KX006" } });
    expect(await previewInvitation({ rpc }, TOKEN)).toEqual({ ok: false, code: "wrongEmail" });
    rpc.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    expect(await previewInvitation({ rpc }, TOKEN)).toEqual({ ok: false, code: "failed" });
  });

  it("answers failed for an empty answer or a role the page doesn't know", async () => {
    rpc.mockResolvedValueOnce({ data: [], error: null });
    expect(await previewInvitation({ rpc }, TOKEN)).toEqual({ ok: false, code: "failed" });
    rpc.mockResolvedValueOnce({ data: [{ company_name: "X", role: "admin" }], error: null });
    expect(await previewInvitation({ rpc }, TOKEN)).toEqual({ ok: false, code: "failed" });
  });
});

describe("acceptAndOpen", () => {
  it("opens an owner's company as his business company and goes to his landing page", async () => {
    acceptInvitation.mockResolvedValue({ ok: true, data: { companyId: COMPANY } });
    expect(await acceptAndOpen(TOKEN)).toEqual({ ok: true, path: "/summary" });
    expect(set).toHaveBeenCalledWith("kontix-business-company", COMPANY, expect.objectContaining({ path: "/" }));
    expect(set).not.toHaveBeenCalledWith("kontix-client", expect.anything(), expect.anything());
  });

  it("opens an accountant's company as a client", async () => {
    role = "accountant";
    acceptInvitation.mockResolvedValue({ ok: true, data: { companyId: COMPANY } });
    await acceptAndOpen(TOKEN);
    expect(set).toHaveBeenCalledWith("kontix-client", COMPANY, expect.objectContaining({ path: "/" }));
    expect(set).not.toHaveBeenCalledWith("kontix-business-company", expect.anything(), expect.anything());
  });

  it("passes a refused invitation's code on and sets no cookie", async () => {
    acceptInvitation.mockResolvedValue({ ok: false, code: "linkInvalid" });
    expect(await acceptAndOpen(TOKEN)).toEqual({ ok: false, code: "linkInvalid" });
    expect(set).not.toHaveBeenCalled();
    expect(landingFor).not.toHaveBeenCalled();
  });

  it("still succeeds when only the shortcut fails: the membership exists", async () => {
    acceptInvitation.mockResolvedValue({ ok: true, data: { companyId: COMPANY } });
    landingFor.mockRejectedValueOnce(new Error("boom"));
    expect(await acceptAndOpen(TOKEN)).toEqual({ ok: true, path: "/" });
  });
});

describe("signOutToInvitation", () => {
  it("signs out and opens sign-in with the invitation as the next page", async () => {
    await expect(signOutToInvitation(TOKEN, "owner")).rejects.toThrow(`to /kycu?next=${encodeURIComponent(`/ftesa/${TOKEN}?si=owner`)}`);
    await expect(signOutToInvitation(TOKEN, ["owner", "x"])).rejects.toThrow(new Error(`to /kycu?next=${encodeURIComponent(`/ftesa/${TOKEN}`)}`));
    expect(signOut).toHaveBeenCalledTimes(2);
  });

  it("doesn't carry a token that isn't one", async () => {
    await expect(signOutToInvitation("//evil.example", "owner")).rejects.toThrow(new Error("to /kycu"));
  });
});
