import { describe, expect, it } from "vitest";
import { ANY_TAB, companyCookie, documentCookies, frameHeader, frameIsStale, parseFrameHeader, rejectedCookieFix, requestKind, staleSubmit } from "./frame-guard";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const jar = (values: Record<string, string>) => (name: string) => values[name];

describe("frameIsStale (#386)", () => {
  it("sees another client opened in another tab, in the freelance frame", () => {
    expect(frameIsStale({ mode: "firm", companyId: A }, jar({ "kontix-mode": "firm", "kontix-client": B }))).toBe(true);
    expect(frameIsStale({ mode: "firm", companyId: A }, jar({ "kontix-mode": "firm", "kontix-client": A }))).toBe(false);
  });

  it("sees another company in Biznesi im, and another mode", () => {
    expect(frameIsStale({ mode: "business", companyId: A }, jar({ "kontix-business-company": B }))).toBe(true);
    expect(frameIsStale({ mode: "business", companyId: A }, jar({ "kontix-mode": "firm", "kontix-business-company": A }))).toBe(true);
  });

  it("takes a missing cookie, a sample client or a mode without a company as no change", () => {
    expect(frameIsStale({ mode: "firm", companyId: A }, jar({}))).toBe(false);
    expect(frameIsStale({ mode: "firm", companyId: null }, jar({ "kontix-client": B }))).toBe(false);
    expect(frameIsStale({ mode: "admin", companyId: null }, jar({ "kontix-mode": "admin", "kontix-client": B }))).toBe(false);
  });
});

describe("the frame header", () => {
  it("goes there and back, and refuses anything else", () => {
    expect(parseFrameHeader(frameHeader({ mode: "firm", companyId: A }))).toEqual({ mode: "firm", companyId: A });
    expect(parseFrameHeader(frameHeader({ mode: "admin", companyId: null }))).toEqual({ mode: "admin", companyId: null });
    expect(parseFrameHeader("firm:x; drop")).toBeNull();
    expect(parseFrameHeader(null)).toBeNull();
  });

  it("names the cookie of each mode", () => {
    expect(companyCookie("firm")).toBe("kontix-client");
    expect(companyCookie("owner")).toBe("kontix-business-company");
    expect(companyCookie("admin")).toBeNull();
  });
});

it("reads the browser's cookies", () => {
  const cookie = documentCookies(`kontix-lang=sq; kontix-client=${A}; bad; kontix-mode=firm`);
  expect(cookie("kontix-client")).toBe(A);
  expect(cookie("kontix-mode")).toBe("firm");
  expect(cookie("missing")).toBeUndefined();
});

describe("rejectedCookieFix", () => {
  it("replaces a company the server refused, as after signing in as somebody else", () => {
    expect(rejectedCookieFix(A, B, B)).toBe(A);
  });

  it("never replaces what another tab has chosen since, a good cookie or a missing one", () => {
    expect(rejectedCookieFix(A, B, "33333333-3333-4333-8333-333333333333")).toBeNull();
    expect(rejectedCookieFix(A, A, B)).toBeNull();
    expect(rejectedCookieFix(A, null, undefined)).toBeNull();
    expect(rejectedCookieFix(null, B, B)).toBeNull();
  });
});

describe("staleSubmit", () => {
  const form = (method: string, attributes: Record<string, string> = {}) =>
    ({ method, getAttribute: (name: string) => attributes[name] ?? null });

  it("stops a form that runs an action by itself, from the server's HTML and from React", () => {
    expect(staleSubmit(form("post", { action: "" }))).toBe("stop");
    expect(staleSubmit(form("get", { action: "javascript:throw new Error('React form unexpectedly submitted.')" }))).toBe("stop");
  });

  it("lets signing out through, and leaves searches and forms with their own code alone", () => {
    expect(staleSubmit(form("post", { [ANY_TAB]: "" }))).toBe("allow");
    expect(staleSubmit(form("get", { action: "/admin/users" }))).toBeNull();
    expect(staleSubmit(form("get"))).toBeNull();
  });
});

describe("requestKind", () => {
  it("knows an action, a page the user opens, and everything else", () => {
    expect(requestKind("/journal", { headers: { "next-action": "abc" } })).toBe("action");
    expect(requestKind("/journal?_rsc=1", { headers: { rsc: "1" } })).toBe("page");
    expect(requestKind(new Request("http://localhost/journal", { headers: { rsc: "1" } }))).toBe("page");
    expect(requestKind("/journal?_rsc=1", { headers: { rsc: "1", "next-router-prefetch": "1" } })).toBeNull();
    expect(requestKind("/api/health")).toBeNull();
  });
});
