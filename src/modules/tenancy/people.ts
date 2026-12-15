// The people of a company (#234): the members and the invitations, from list_members and list_invitations
// (20261213120000_invitations.sql), which decide who may read what. Relative imports, so vitest can load this file.
import { INVITE_ROLES, type InviteRole } from "./invitations";

type Db = { rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }> };

export type Member = { userId: string; name: string; email: string; role: "admin" | "accountant" | "owner"; since: string };
export type InvitationRow = {
  id: string; email: string; role: InviteRole; status: "open" | "expired" | "accepted" | "revoked";
  invitedBy: string; createdAt: string; expiresAt: string;
  /** What revoke_invitation would answer: the admin takes back any open one, an accountant only their own. */
  canRevoke: boolean;
};

const MEMBER_ROLES = ["admin", "accountant", "owner"] as const;
const STATUSES = ["open", "expired", "accepted", "revoked"] as const;
const text = (value: unknown) => (typeof value === "string" ? value : "");

export async function listMembers(db: Db, companyId: string): Promise<Member[]> {
  const { data, error } = await db.rpc("list_members", { p_company_id: companyId });
  if (error) throw new Error(`list_members failed (${error.code ?? "unknown"})`);
  return (Array.isArray(data) ? data : []).flatMap((row) => {
    const role = MEMBER_ROLES.find((r) => r === row?.role);
    return role && typeof row.user_id === "string"
      ? [{ userId: row.user_id, name: text(row.name), email: text(row.email), role, since: text(row.since) }]
      : [];
  });
}

/** Only the admin and the accountant read them; anyone else gets an empty list, not an error. */
export async function listInvitations(db: Db, companyId: string): Promise<InvitationRow[]> {
  const { data, error } = await db.rpc("list_invitations", { p_company_id: companyId });
  if (error) {
    if (error.message?.includes("KX006")) return [];
    throw new Error(`list_invitations failed (${error.code ?? "unknown"})`);
  }
  return (Array.isArray(data) ? data : []).flatMap((row) => {
    const role = INVITE_ROLES.find((r) => r === row?.role);
    const status = STATUSES.find((s) => s === row?.status);
    return role && status && typeof row.id === "string"
      ? [{ id: row.id, email: text(row.email), role, status, invitedBy: text(row.invited_by_name), createdAt: text(row.created_at), expiresAt: text(row.expires_at),
          canRevoke: row.can_revoke === true }]
      : [];
  });
}

/** What a user may invite: the admin an owner or an accountant, an accountant an owner, nobody else anyone. */
export function rolesToInvite(role: string): readonly InviteRole[] {
  return role === "admin" ? INVITE_ROLES : role === "accountant" ? ["owner"] : [];
}
