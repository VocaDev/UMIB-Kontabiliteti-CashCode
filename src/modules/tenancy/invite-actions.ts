"use server";

// The invitation actions (#227): invite, accept, revoke. Each gets the user, checks the input and calls
// the database function as that user, which decides who may do what. An unexpected error becomes
// "failed", so the screen shows a message instead of the error page.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { after } from "next/server";
import { sendInviteEmail } from "../../lib/supabase/admin";
import { createClient } from "../../lib/supabase/server";
import type { ActionResult } from "../ledger";
import { fromInviteError, inviteLink, parseId, parseInvite, parseToken, type InviteErrorCode } from "./invitations";
import { inviteGuard } from "./rate-limits";
import { siteOrigin } from "./session";

type Db = Awaited<ReturnType<typeof createClient>>;
type Result<T> = ActionResult<T, InviteErrorCode>;

async function asUser<T>(work: (db: Db, userId: string) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    const db = await createClient();
    const { data } = await db.auth.getUser();
    if (!data.user) return { ok: false, code: "signedOut" };
    return await work(db, data.user.id);
  } catch (error) {
    console.error("invitation action failed", error);
    return { ok: false, code: "failed" };
  }
}

/**
 * Makes the invitation and returns its link, always, for the screen to show and copy. With the secret
 * key set, Supabase also tries to send its invitation email with the link. The answer never says whether
 * the email went: Supabase refuses it for an address that already has an account, so "not sent" would
 * tell anyone who has a Kontix account. For the same reason it is sent after the response: Supabase
 * answers faster for an account that exists. A failed email is only logged on the server (by its code).
 */
export async function inviteMember(input: unknown): Promise<Result<{ link: string }>> {
  return asUser(async (db, userId) => {
    const parsed = parseInvite(input);
    if (!parsed.ok) return parsed;
    const { companyId, email, role } = parsed.data;
    const { data: token, error } = await db.rpc("invite_user", { p_company_id: companyId, p_email: email, p_role: role });
    if (error || typeof token !== "string") {
      return { ok: false, code: fromInviteError(error, { KX006: "notAllowed", KX010: "alreadyMember", KX019: "tooMany", KX023: "hourLimit" }) };
    }
    const link = inviteLink(await siteOrigin(), token, role);
    if (inviteGuard.allowed(userId, email)) {
      after(() => sendInviteEmail(email, link).catch(() => console.error("invitation email not sent", "network")));
    }
    return { ok: true, data: { link } };
  });
}

/** The accept page (#234): joins the company of the link, if it is the signed-in user's confirmed email. */
export async function acceptInvitation(token: unknown): Promise<Result<{ companyId: string }>> {
  return asUser(async (db) => {
    const valid = parseToken(token);
    if (!valid) return { ok: false, code: "linkInvalid" };
    const { data, error } = await db.rpc("accept_invitation", { p_token: valid });
    if (error || typeof data !== "string") {
      return { ok: false, code: fromInviteError(error, { KX006: "wrongEmail", KX010: "alreadyJoined", KX018: "linkInvalid" }) };
    }
    return { ok: true, data: { companyId: data } };
  });
}

/** The admin, or the accountant who sent it, takes back an open invitation. */
export async function revokeInvitation(invitationId: unknown): Promise<Result<null>> {
  return asUser(async (db) => {
    const id = parseId(invitationId);
    if (!id) return { ok: false, code: "invalid" };
    const { error } = await db.rpc("revoke_invitation", { p_invitation_id: id });
    if (error) return { ok: false, code: fromInviteError(error, { KX006: "notAllowed", KX010: "notOpen" }) };
    return { ok: true, data: null };
  });
}
