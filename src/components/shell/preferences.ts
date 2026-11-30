import { LANGS, type Lang } from "./messages";
import { MODES, type Mode } from "./nav-config";

// Where the user's choices are kept. Language and the mock mode are cookies, so the
// server renders the right text. Theme and sidebar are in localStorage and are put on
// <html> as data-theme and data-sidebar by PRE_PAINT_SCRIPT, before the first paint.
export const BUSINESS_COMPANY_COOKIE = "kontix-business-company";
export const BUSINESS_PERIOD_COOKIE = "kontix-business-period";
export const LANG_COOKIE = "kontix-lang";
export const MODE_COOKIE = "kontix-mode";
// The client the freelance accountant has open. A cookie, so the server pages know whose books to read.
export const CLIENT_COOKIE = "kontix-client";
export const THEME_KEY = "kontix-theme";
export const SIDEBAR_KEY = "kontix-sidebar";

export type Theme = "light" | "dark";
export type SidebarState = "pinned" | "rail";

export function parseLang(value: string | undefined): Lang {
  return LANGS.find((lang) => lang === value) ?? "sq";
}

export function parseMode(value: string | undefined): Mode {
  return MODES.find((mode) => mode === value) ?? "firm";
}

// Storage can be blocked (private windows, strict settings). Then the choice
// lasts until the page is reloaded.
export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export function writeCookie(name: string, value: string) {
  try {
    document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`;
  } catch {}
}

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  writeStorage(THEME_KEY, theme);
}

export function toggleSidebar() {
  const next: SidebarState = document.documentElement.dataset.sidebar === "rail" ? "pinned" : "rail";
  document.documentElement.dataset.sidebar = next;
  writeStorage(SIDEBAR_KEY, next);
}

// Runs in <head> before the page is painted, so there is no flash of the wrong theme
// or sidebar. With no saved theme it follows the OS. Below 1180 px the sidebar starts
// as a rail, as in the prototype, without saving that.
export const PRE_PAINT_SCRIPT = `(function(){var d=document.documentElement,t=null,s=null;try{t=localStorage.getItem(${JSON.stringify(THEME_KEY)});s=localStorage.getItem(${JSON.stringify(SIDEBAR_KEY)})}catch(e){}d.dataset.theme=t==="dark"||t==="light"?t:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";d.dataset.sidebar=s==="rail"||innerWidth<=1180?"rail":"pinned"})()`;
