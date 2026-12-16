// Invitations (#227): checking the input and the error codes. The database functions of
// 20261209100000_invitations.sql decide who may do what; this file only shapes their input and output.

export const INVITE_ROLES = ["owner", "accountant"] as const;
export type InviteRole = (typeof INVITE_ROLES)[number];

/** The accept page (#234). The link is {origin}/ftesa/{token}. */
export const INVITE_PATH = "/ftesa";

export const INVITE_ERROR_CODES = [
  "signedOut", "invalid", "notAllowed", "alreadyMember", "alreadyJoined",
  "tooMany", "hourLimit", "linkInvalid", "wrongEmail", "notOpen", "failed",
] as const;
export type InviteErrorCode = (typeof INVITE_ERROR_CODES)[number];

/** The key of the message in sq.json and en.json for a code. */
export function inviteErrorKey(code: InviteErrorCode) {
  return `invite.error.${code}` as const;
}

// The same rule as the database: one @, a dot after it, no spaces, at most 254 characters.
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const TOKEN = /^[\da-f]{64}$/;

export type NewInvitation = { companyId: string; email: string; role: InviteRole };

export function parseInvite(input: unknown): { ok: true; data: NewInvitation } | { ok: false; code: "invalid" } {
  const { companyId, email, role } = (input ?? {}) as Record<string, unknown>;
  const clean = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (typeof companyId !== "string" || !UUID.test(companyId) || clean.length > 254 || !EMAIL.test(clean)
      || !INVITE_ROLES.includes(role as InviteRole)) {
    return { ok: false, code: "invalid" };
  }
  return { ok: true, data: { companyId, email: clean, role: role as InviteRole } };
}

export const parseToken = (input: unknown) => (typeof input === "string" && TOKEN.test(input) ? input : null);
export const parseId = (input: unknown) => (typeof input === "string" && UUID.test(input) ? input : null);

/** The link carries the role as ?si=, only so the sign-up page can preset the account type; the database decides the real role. */
export const inviteLink = (origin: string, token: string, role?: InviteRole) =>
  `${origin}${INVITE_PATH}/${token}${role ? `?si=${role}` : ""}`;

/** The account type a sign-up from an invitation link starts with: an owner is a business, an accountant an accountant. */
export function inviteAccountType(next: unknown): "business" | "accountant" | undefined {
  if (typeof next !== "string") return undefined;
  const match = /^\/ftesa\/[\da-f]{64}\?si=(owner|accountant)$/.exec(next);
  return match ? (match[1] === "owner" ? "business" : "accountant") : undefined;
}

/** Maps the database's KX codes to the action's codes; 22023 is a bad email; anything else is "failed". */
export function fromInviteError(
  error: { code?: string; message?: string } | null | undefined,
  codes: Partial<Record<"KX006" | "KX010" | "KX018" | "KX019" | "KX023", InviteErrorCode>>,
): InviteErrorCode {
  if (error?.code === "22023") return "invalid";
  const found = /\bKX\d{3}\b/.exec(error?.message ?? "")?.[0] as keyof typeof codes | undefined;
  return (found && codes[found]) || "failed";
}
