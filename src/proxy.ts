import type { NextRequest } from "next/server";
import { homePathFor } from "@/modules/tenancy";
import { MODE_COOKIE } from "@/components/shell/preferences";
import { redirectKeepingSession, updateSession } from "@/lib/supabase/proxy";

// Runs before every page. It keeps the session fresh, and sends a signed-in user
// who opens "/" to the home page of their mode, so "/" stays free for the public
// website (#67).
export async function proxy(request: NextRequest) {
  const { response, signedIn } = await updateSession(request);

  if (signedIn && request.nextUrl.pathname === "/") {
    const to = request.nextUrl.clone();
    to.pathname = homePathFor(request.cookies.get(MODE_COOKIE)?.value);
    return redirectKeepingSession(to, response);
  }

  return response;
}

export const config = {
  // Every path except Next.js files and static images.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
