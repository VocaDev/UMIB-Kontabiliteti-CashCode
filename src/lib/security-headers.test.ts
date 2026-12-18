import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders } from "./security-headers";
import nextConfig from "../../next.config";

const names = (env: Record<string, string>) => securityHeaders(env).map((header) => header.key);
const value = (env: Record<string, string>, key: string) => securityHeaders(env).find((header) => header.key === key)?.value;

describe("securityHeaders", () => {
  const production = { NODE_ENV: "production" };

  it("sends the full set in production", () => {
    expect(names(production)).toEqual([
      "Content-Security-Policy-Report-Only",
      "Strict-Transport-Security",
      "X-Frame-Options",
      "X-Content-Type-Options",
      "Referrer-Policy",
      "Permissions-Policy",
    ]);
    expect(value(production, "X-Frame-Options")).toBe("DENY");
    expect(value(production, "Strict-Transport-Security")).toMatch(/max-age=\d{8,}/);
    expect(value(production, "X-Content-Type-Options")).toBe("nosniff");
  });

  it("enforces the policy only when CSP_MODE=enforce", () => {
    expect(names({ ...production, CSP_MODE: "enforce" })).toContain("Content-Security-Policy");
    expect(names({ ...production, CSP_MODE: "enforce" })).not.toContain("Content-Security-Policy-Report-Only");
  });

  it("leaves the policy out of the dev server, which needs eval for hot reload", () => {
    expect(names({ NODE_ENV: "development" })).not.toContain("Content-Security-Policy-Report-Only");
    expect(names({ NODE_ENV: "development" })).toContain("X-Frame-Options");
  });

  it("keeps the camera for the app's own photo upload and denies the rest", () => {
    expect(value(production, "Permissions-Policy")).toContain("camera=(self)");
    expect(value(production, "Permissions-Policy")).toContain("microphone=()");
  });
});

describe("contentSecurityPolicy", () => {
  it("allows only the app, Supabase and the tracker to be contacted", () => {
    const policy = contentSecurityPolicy({
      NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
      NEXT_PUBLIC_SENTRY_DSN: "https://key@o1.ingest.sentry.io/2",
    });
    expect(policy).toContain("connect-src 'self' https://abc.supabase.co wss://abc.supabase.co https://o1.ingest.sentry.io;");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("default-src 'self'");
  });

  it("upgrades insecure requests only when enforced, because report-only logs a warning about it", () => {
    expect(contentSecurityPolicy({ CSP_MODE: "enforce" })).toContain("upgrade-insecure-requests");
    expect(contentSecurityPolicy({})).not.toContain("upgrade-insecure-requests");
  });

  it("does not open the tracker when error tracking is off", () => {
    expect(contentSecurityPolicy({ NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co", NEXT_PUBLIC_SENTRY_DSN: "" })).not.toMatch(/sentry/);
  });
});

describe("next.config", () => {
  it("hides x-powered-by and applies the headers to every path", async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    const rules = await nextConfig.headers!();
    expect(rules[0].source).toBe("/:path*");
    expect(rules[0].headers.map((header) => header.key)).toContain("X-Frame-Options");
  });
});
