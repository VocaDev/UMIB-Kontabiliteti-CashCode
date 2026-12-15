// "Njerëzit" (#234): members, and open invitations only for who may see them.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const listMembers = vi.fn();
const listInvitations = vi.fn();
vi.mock("@/modules/tenancy/people", () => ({ listMembers, listInvitations }));
vi.mock("@/components/business/i18n", () => ({
  serverT: async () => ({ t: (key: string, vars?: Record<string, string>) => key + (vars ? JSON.stringify(vars) : "") }),
  formatDate: (iso: string) => iso.slice(0, 10),
}));
vi.mock("@/components/business/parts", () => ({
  Section: ({ title, count, children }: { title: string; count?: number; children: unknown }) => [`<h2>${title}(${count})</h2>`, children],
  List: ({ children }: { children: unknown }) => children,
  Row: ({ children, aside }: { children: unknown; aside: unknown }) => ["<li>", children, aside, "</li>"],
}));
vi.mock("./revoke-button", () => ({ RevokeButton: ({ invitationId }: { invitationId: string }) => `<button>revoke:${invitationId}</button>` }));

const { PeopleList } = await import("./people-list");
const render = async (canInvite: boolean) => renderToStaticMarkup(await PeopleList({ db: {} as never, companyId: "c1", canInvite }));
const member = (userId: string, name: string, email: string, role: string) => ({ userId, name, email, role, since: "2026-12-01T00:00:00Z" });

beforeEach(() => {
  vi.clearAllMocks();
  listMembers.mockResolvedValue([member("u1", "Ana", "ana@furra.ks", "admin"), member("u2", "", "o@furra.ks", "owner")]);
  listInvitations.mockResolvedValue([
    { id: "i1", email: "n@furra.ks", role: "accountant", status: "open", invitedBy: "Ana", createdAt: "", expiresAt: "2026-12-10T00:00:00Z", canRevoke: true },
    { id: "i2", email: "old@furra.ks", role: "owner", status: "revoked", invitedBy: "Ana", createdAt: "", expiresAt: "2026-12-10T00:00:00Z", canRevoke: false },
  ]);
});

describe("PeopleList", () => {
  it("lists the members with name or email, role and since", async () => {
    const html = await render(true);
    expect(html).toContain("people.title(2)");
    expect(html).toContain("Ana");
    expect(html).toContain("ana@furra.ks · people.role.admin");
    expect(html).toContain("o@furra.ks");
    expect(html).toContain("people.since{&quot;date&quot;:&quot;2026-12-01&quot;}");
  });

  it("shows only the open invitations, with Revoke", async () => {
    const html = await render(true);
    expect(html).toContain("n@furra.ks");
    expect(html).toContain("revoke:i1");
    expect(html).not.toContain("old@furra.ks");
  });

  it("shows who sent an invitation the user can't take back, without Revoke", async () => {
    listInvitations.mockResolvedValue([
      { id: "i3", email: "k@furra.ks", role: "owner", status: "open", invitedBy: "Ana", createdAt: "", expiresAt: "2026-12-10T00:00:00Z", canRevoke: false },
    ]);
    const html = await render(true);
    expect(html).toContain("k@furra.ks");
    expect(html).toContain("people.invitedBy{&quot;name&quot;:&quot;Ana&quot;}");
    expect(html).not.toContain("revoke:");
  });

  it("shows a message instead of breaking the page when the people can't be read", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    listMembers.mockRejectedValueOnce(new Error("list_members failed (08006)"));
    const html = await render(true);
    expect(html).toContain("people.failed");
    expect(html).not.toContain("n@furra.ks");
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
  });

  it("doesn't read or show invitations for an owner", async () => {
    const html = await render(false);
    expect(listInvitations).not.toHaveBeenCalled();
    expect(html).not.toContain("n@furra.ks");
    expect(html).not.toContain("people.open");
  });
});
