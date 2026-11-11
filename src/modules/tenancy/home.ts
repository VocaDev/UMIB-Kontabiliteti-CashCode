import { HOME, MODES, type Mode } from "../../components/shell/nav-config";

// The home page of a mode, from the raw value of the mode cookie.
// An unknown or missing value falls back to firm, the default mode in
// parseMode (shell/preferences.ts). That file isn't imported here because its
// "@/" imports don't resolve in Vitest.
// TODO(#66): the mode will come from profiles.account_type and the user's role.
export function homePathFor(modeCookie: string | undefined): string {
  const mode: Mode = MODES.find((m) => m === modeCookie) ?? "firm";
  return `/${HOME[mode]}`;
}
