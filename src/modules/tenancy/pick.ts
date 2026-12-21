// Which of the signed-in user's companies a request works in. Pure, so the tests need no cookies.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import type { Mode } from "../../components/shell/nav-config";

type Role = "admin" | "accountant" | "owner";

/**
 * Own business: the company picked in the company switcher, else the first membership.
 * Freelance (#226): the open client, among the companies where the user is admin or accountant; a company
 * the user only owns (the CEO view) is never a client. With no such company there is nothing to open, and
 * the freelance pages show how to add the first client.
 */
export function pickMembership<M extends { role: Role; company: { id: string } }>(
  memberships: M[], mode: Mode, businessCompanyId: string | undefined, clientId: string | undefined,
): { memberships: M[]; membership: M } | null {
  const usable = mode === "firm" ? memberships.filter(({ role }) => role !== "owner") : memberships;
  const chosen = mode === "firm" ? clientId : businessCompanyId;
  const membership = usable.find(({ company }) => company.id === chosen) ?? usable[0];
  return membership ? { memberships: usable, membership } : null;
}
