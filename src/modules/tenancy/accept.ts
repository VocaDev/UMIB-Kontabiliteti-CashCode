// The accept page of an invitation (#234): what to show before accepting. The database function
// invitation_preview decides who may see it (the invited, confirmed email), so a link in the wrong hands
// tells nothing about the company.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { fromInviteError, parseToken, type InviteErrorCode, type InviteRole } from "./invitations";

type Db = { rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }> };

export type Preview = { ok: true; companyName: string; role: InviteRole } | { ok: false; code: InviteErrorCode };

export async function previewInvitation(db: Db, token: unknown): Promise<Preview> {
  const valid = parseToken(token);
  if (!valid) return { ok: false, code: "linkInvalid" };
  const { data, error } = await db.rpc("invitation_preview", { p_token: valid });
  if (error) return { ok: false, code: fromInviteError(error, { KX006: "wrongEmail", KX018: "linkInvalid" }) };
  const row = Array.isArray(data) ? data[0] : null;
  const role = row?.role === "owner" || row?.role === "accountant" ? row.role : null;
  if (!row || typeof row.company_name !== "string" || !role) return { ok: false, code: "failed" };
  return { ok: true, companyName: row.company_name, role };
}
