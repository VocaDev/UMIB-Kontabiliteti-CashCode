// The people of a company (#234): the reads shape the database's rows, and the roles a user may invite.
import { describe, expect, it, vi } from "vitest";
import { listInvitations, listMembers, rolesToInvite } from "./people";

const C = "11111111-1111-4111-8111-111111111111";
type Reply = { data: unknown; error: { code?: string; message?: string } | null };
const db = (reply: Reply) => ({ rpc: vi.fn(async () => reply) });

describe("listMembers", () => {
  it("returns the members with their role, and skips a row with an unknown role or no id", async () => {
    const fake = db({ data: [
      { user_id: "u1", name: "Ana", email: "ana@furra.ks", role: "admin", since: "2026-12-01T10:00:00Z" },
      { user_id: "u2", name: null, email: "o@furra.ks", role: "owner", since: "2026-12-02T10:00:00Z" },
      { user_id: "u3", name: "X", email: "x@furra.ks", role: "root", since: "" },
      { name: "no id", role: "admin" },
    ], error: null });
    expect(await listMembers(fake, C)).toEqual([
      { userId: "u1", name: "Ana", email: "ana@furra.ks", role: "admin", since: "2026-12-01T10:00:00Z" },
      { userId: "u2", name: "", email: "o@furra.ks", role: "owner", since: "2026-12-02T10:00:00Z" },
    ]);
    expect(fake.rpc).toHaveBeenCalledWith("list_members", { p_company_id: C });
  });

  it("throws on a database error, so the page shows an error and not an empty list", async () => {
    await expect(listMembers(db({ data: null, error: { code: "08006" } }), C)).rejects.toThrow("list_members failed (08006)");
  });
});

describe("listInvitations", () => {
  it("returns the invitations with their status, and skips an unknown status or role", async () => {
    const fake = db({ data: [
      { id: "i1", email: "n@furra.ks", role: "accountant", status: "open", invited_by_name: "Ana", created_at: "a", expires_at: "b", can_revoke: true },
      { id: "i4", email: "z@furra.ks", role: "owner", status: "open", invited_by_name: "Ana", created_at: "a", expires_at: "b" },
      { id: "i2", email: "m@furra.ks", role: "owner", status: "gone", invited_by_name: null, created_at: "a", expires_at: "b" },
      { id: "i3", email: "k@furra.ks", role: "admin", status: "open", invited_by_name: null, created_at: "a", expires_at: "b" },
    ], error: null });
    expect(await listInvitations(fake, C)).toEqual([
      { id: "i1", email: "n@furra.ks", role: "accountant", status: "open", invitedBy: "Ana", createdAt: "a", expiresAt: "b", canRevoke: true },
      { id: "i4", email: "z@furra.ks", role: "owner", status: "open", invitedBy: "Ana", createdAt: "a", expiresAt: "b", canRevoke: false },
    ]);
  });

  it("is empty for an owner (KX006) and throws on any other error", async () => {
    expect(await listInvitations(db({ data: null, error: { message: "KX006" } }), C)).toEqual([]);
    await expect(listInvitations(db({ data: null, error: { code: "XX000", message: "boom" } }), C)).rejects.toThrow("list_invitations failed");
  });
});

describe("rolesToInvite", () => {
  it("lets the admin invite an owner or an accountant, an accountant only an owner, and an owner nobody", () => {
    expect(rolesToInvite("admin")).toEqual(["owner", "accountant"]);
    expect(rolesToInvite("accountant")).toEqual(["owner"]);
    expect(rolesToInvite("owner")).toEqual([]);
    expect(rolesToInvite("")).toEqual([]);
  });
});
