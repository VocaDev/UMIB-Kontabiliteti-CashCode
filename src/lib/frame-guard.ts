import { BUSINESS_COMPANY_COOKIE, CLIENT_COOKIE, MODE_COOKIE } from "../components/shell/preferences";

// Two tabs, one cookie (#386). The open company (and the mode) live in cookies, which every tab shares.
// A tab keeps the frame it rendered first, so after another tab opens company B, this tab's top bar can
// still say A while its next page, and its next write, read B. These helpers compare what a frame shows
// with what the cookies say now: the frame reloads itself when they differ, and every server action it
// sends says which company it shows, so the server refuses a write meant for another company.

/** The request header that names the frame's mode and company on every server action. */
export const FRAME_HEADER = "x-kontix-frame";

/** What a frame shows: its mode, and the company of that mode when it is a real one. */
export type Frame = { mode: string; companyId: string | null };

/** The cookie that holds the open company of a mode, or null for a mode without one. */
export function companyCookie(mode: string): string | null {
  if (mode === "firm") return CLIENT_COOKIE;
  if (mode === "business" || mode === "owner") return BUSINESS_COMPANY_COOKIE;
  return null;
}

export const frameHeader = (frame: Frame) => `${frame.mode}:${frame.companyId ?? ""}`;

export function parseFrameHeader(value: string | null | undefined): Frame | null {
  const match = /^([a-z]{1,20}):([0-9a-f-]{0,36})$/i.exec(value ?? "");
  return match ? { mode: match[1], companyId: match[2] || null } : null;
}

type Jar = (name: string) => string | undefined;

/**
 * True when the cookies now point at another mode or another company than the frame shows. A missing
 * cookie is no change: the server then opens the same default as when the frame was drawn.
 */
export function frameIsStale(frame: Frame, cookie: Jar): boolean {
  const mode = cookie(MODE_COOKIE);
  if (mode && mode !== frame.mode) return true;
  const name = companyCookie(frame.mode);
  if (!name || !frame.companyId) return false;
  const company = cookie(name);
  return Boolean(company) && company !== frame.companyId;
}

/**
 * The cookie value to write back when the server opened another company than the cookie named, for example
 * a company the user has left or one of the user who was signed in before. The server has already refused
 * exactly that value, so the frame may replace it; without this every write from the tab would be refused.
 * Null when there is nothing to put right, and when the cookie has changed since: then another tab chose.
 */
export function rejectedCookieFix(opened: string | null, seen: string | null, now: string | undefined): string | null {
  return opened && seen && seen !== opened && now === seen ? opened : null;
}

/** What the frame does with a request of the app: name the company (an action), or check itself after it (a page). */
export function requestKind(input: RequestInfo | URL, init?: RequestInit): "action" | "page" | null {
  const has = (name: string) => new Headers(init?.headers).has(name) || (input instanceof Request && input.headers.has(name));
  if (has("next-action")) return "action";
  return has("rsc") && !has("next-router-prefetch") ? "page" : null;
}

/** The attribute of a form that works from a tab whose company is no longer the open one: signing out. */
export const ANY_TAB = "data-any-tab";

/**
 * What to do when a form is submitted from a stale frame. A form that runs a server action by itself has no
 * code that catches a refused request, so it is stopped before it starts; signing out goes through. A form
 * that only changes the address (a search) is left alone, and one with its own code gets the refusal there.
 */
export function staleSubmit(form: { method: string; getAttribute(name: string): string | null }): "stop" | "allow" | null {
  const runsAction = form.method === "post" || (form.getAttribute("action") ?? "").startsWith("javascript:");
  if (!runsAction) return null;
  return form.getAttribute(ANY_TAB) === null ? "stop" : "allow";
}

/** The browser's cookies as a lookup, for frameIsStale in the frame. */
export function documentCookies(source: string): Jar {
  const values = new Map<string, string>();
  for (const part of source.split(";")) {
    const at = part.indexOf("=");
    if (at < 0) continue;
    const name = part.slice(0, at).trim();
    try {
      values.set(name, decodeURIComponent(part.slice(at + 1).trim()));
    } catch {
      values.set(name, part.slice(at + 1).trim());
    }
  }
  return (name) => values.get(name);
}
