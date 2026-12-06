import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { redirectKeepingSession, updateSession } from "./proxy";

vi.mock("@supabase/ssr", () => ({ createServerClient: vi.fn() }));

const request = () => new NextRequest("https://kontix.test/business-summary");

type Cookies = { setAll: (cookies: { name: string; value: string; options: object }[], headers: Record<string, string>) => void };

/** Makes createServerClient return a client whose getClaims answers with `claims` (undefined means data: null). */
function answerWith(claims: unknown, beforeAnswer?: (cookies: Cookies) => void) {
  const getClaims = vi.fn(async () => {
    const [, , options] = vi.mocked(createServerClient).mock.calls[0];
    beforeAnswer?.(options.cookies as unknown as Cookies);
    return { data: claims === undefined ? null : { claims } };
  });
  vi.mocked(createServerClient).mockReturnValue({ auth: { getClaims } } as never);
  return getClaims;
}

beforeEach(() => {
  vi.mocked(createServerClient).mockReset();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-key");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("updateSession", () => {
  it("Missing URL: signed out and no client created", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const result = await updateSession(request());
    expect(result.signedIn).toBe(false);
    expect(vi.mocked(createServerClient)).not.toHaveBeenCalled();
  });

  it("Missing key: signed out and no client created", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const result = await updateSession(request());
    expect(result.signedIn).toBe(false);
    expect(vi.mocked(createServerClient)).not.toHaveBeenCalled();
  });

  it("Signed in: client called and signedIn true", async () => {
    const getClaims = answerWith({ sub: "user-1" });
    const result = await updateSession(request());
    expect(result.signedIn).toBe(true);
    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(vi.mocked(createServerClient)).toHaveBeenCalledWith(
      "https://example.supabase.co",
      "test-key",
      expect.anything()
    );
  });

  it("Signed out when no usable user id", async () => {
    // undefined
    answerWith(undefined);
    let result = await updateSession(request());
    expect(result.signedIn).toBe(false);
    // null
    vi.mocked(createServerClient).mockReset();
    answerWith(null);
    result = await updateSession(request());
    expect(result.signedIn).toBe(false);
    // empty object
    vi.mocked(createServerClient).mockReset();
    answerWith({});
    result = await updateSession(request());
    expect(result.signedIn).toBe(false);
    // sub empty string
    vi.mocked(createServerClient).mockReset();
    answerWith({ sub: "" });
    result = await updateSession(request());
    expect(result.signedIn).toBe(false);
  });

  it("A refreshed session cookie and its no-cache headers end up on the response", async () => {
    answerWith({ sub: "user-1" }, (cookies) =>
      cookies.setAll([
        { name: "sb-token", value: "fresh", options: { path: "/" } },
      ], { "cache-control": "private, no-store" })
    );
    const { response } = await updateSession(request());
    expect(response.cookies.get("sb-token")?.value).toBe("fresh");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("Nothing refreshed: status 200 and no cookies", async () => {
    answerWith({ sub: "user-1" });
    const { response } = await updateSession(request());
    expect(response.status).toBe(200);
    expect(response.cookies.getAll()).toEqual([]);
  });
});

describe("redirectKeepingSession", () => {
  it("Keeps session cookie and no-cache headers on redirect", () => {
    const from = NextResponse.next();
    from.cookies.set("sb-token", "abc");
    from.headers.set("cache-control", "private, no-store");
    from.headers.set("pragma", "no-cache");
    from.headers.set("expires", "0");
    const redirect = redirectKeepingSession(new URL("https://kontix.test/kycu"), from);
    expect(redirect.status).toBe(307);
    expect(redirect.headers.get("location")).toBe("https://kontix.test/kycu");
    expect(redirect.cookies.get("sb-token")?.value).toBe("abc");
    expect(redirect.headers.get("cache-control")).toBe("private, no-store");
    expect(redirect.headers.get("pragma")).toBe("no-cache");
    expect(redirect.headers.get("expires")).toBe("0");
  });

  it("No cookies or cache headers preserved", () => {
    const from = NextResponse.next();
    const redirect = redirectKeepingSession(new URL("https://kontix.test/kycu"), from);
    expect(redirect.headers.get("location")).toBe("https://kontix.test/kycu");
    expect(redirect.cookies.getAll()).toEqual([]);
    expect(redirect.headers.get("cache-control")).toBeNull();
    expect(redirect.headers.get("pragma")).toBeNull();
    expect(redirect.headers.get("expires")).toBeNull();
  });
});
