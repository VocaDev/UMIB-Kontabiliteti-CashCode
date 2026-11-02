import { cookies } from "next/headers";
import { LANG_COOKIE, MODE_COOKIE, parseLang, parseMode } from "./preferences";

// Server-side reads of the choices kept in cookies.
export async function readLang() {
  return parseLang((await cookies()).get(LANG_COOKIE)?.value);
}

export async function readMode() {
  return parseMode((await cookies()).get(MODE_COOKIE)?.value);
}
