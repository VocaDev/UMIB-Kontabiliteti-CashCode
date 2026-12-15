// The security headers every response carries (#250). Used by next.config.ts, which cannot use
// the "@/" alias, so this file imports nothing from the app.

type Env = Record<string, string | undefined>;

function origin(url: string | undefined): string | undefined {
  try {
    return url ? new URL(url).origin : undefined;
  } catch {
    return undefined;
  }
}

// The browser talks to Supabase (auth) and, when error tracking is on, to the tracker.
// Both come from the same env vars the app already reads, so nothing is hard-coded here.
export function contentSecurityPolicy(env: Env = process.env): string {
  const supabase = origin(env.NEXT_PUBLIC_SUPABASE_URL);
  const supabaseSocket = supabase?.replace(/^http/, "ws");
  const tracker = origin(env.NEXT_PUBLIC_SENTRY_DSN?.trim() || undefined);
  const connect = ["'self'", supabase, supabaseSocket, tracker].filter(Boolean).join(" ");
  return [
    "default-src 'self'",
    // Next.js and the pre-paint theme script (src/components/shell/preferences.ts) are inline.
    // Moving to nonces needs every page to render per request; until then 'unsafe-inline' stays.
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connect}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    // The twin of X-Frame-Options: nobody may put the app in a frame.
    "frame-ancestors 'none'",
    // A browser ignores this one in a report-only policy and logs a warning about it on every page.
    ...(env.CSP_MODE === "enforce" ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export function securityHeaders(env: Env = process.env): { key: string; value: string }[] {
  const production = env.NODE_ENV === "production";
  // CSP_MODE=enforce blocks what the policy forbids. Anything else only reports it to the browser
  // console, so a new policy can be watched for a few days before it is enforced.
  const cspHeader = env.CSP_MODE === "enforce" ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";
  return [
    // The dev server needs eval and websockets for hot reload, so the policy is for builds only.
    ...(production ? [{ key: cspHeader, value: contentSecurityPolicy(env) }] : []),
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // The camera stays on for the app itself: the photo upload on phones uses it.
    {
      key: "Permissions-Policy",
      value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), interest-cohort=()",
    },
  ];
}
