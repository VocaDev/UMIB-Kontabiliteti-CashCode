import { NextResponse, type NextRequest } from "next/server";
import { SIGNED_OUT_ONLY, SIGN_IN_PATH, homePathFor, isPublicPath } from "@/modules/tenancy";
import { BUSINESS_RETURN_TO_HEADER, isBusinessReadPath } from "@/modules/tenancy/home";
import { MODE_COOKIE } from "@/components/shell/preferences";
import { redirectKeepingSession, updateSession } from "@/lib/supabase/proxy";

// Runs before every page. It keeps the session fresh and:
// - sends signed-out visitors to sign-in. The #109 read-only routes render their own sign-in link;
// - sends a signed-in user from "/" and the sign-in and sign-up forms to the home
//   page of their mode, so "/" stays free for the public website (#67).
// This only decides redirects. The data is protected by Row Level Security.
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // Missing subpages of the public site belong to the website's 404, never to a sign-in flow.
  if (/^\/(per-kontabiliste|per-biznese|cmimet|kontakt|privatesia|kushtet|maintenance)\//.test(pathname)) {
    return NextResponse.rewrite(new URL("/404", request.url), { status: 404 });
  }
  if (pathname === "/404" || pathname === "/sitemap.xml") return NextResponse.next();
  const businessRead = isBusinessReadPath(pathname);
  if (businessRead) request.headers.set(BUSINESS_RETURN_TO_HEADER, `${pathname}${search}`);
  const { response, signedIn } = await updateSession(request);

  if (!signedIn && !isPublicPath(pathname) && !businessRead) {
    const to = request.nextUrl.clone();
    to.pathname = SIGN_IN_PATH;
    to.search = "";
    to.searchParams.set("next", `${pathname}${search}`);
    return redirectKeepingSession(to, response);
  }

  if (signedIn && (pathname === "/" || SIGNED_OUT_ONLY.includes(pathname))) {
    const to = request.nextUrl.clone();
    to.pathname = homePathFor(request.cookies.get(MODE_COOKIE)?.value);
    to.search = "";
    return redirectKeepingSession(to, response);
  }

  return response;
}

export const config = {
  // Every path except Next.js files, robots.txt, the uptime check (/api/health, #250), and static images and videos.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|api/health$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|avif|webm|mp4)$).*)"],
};
