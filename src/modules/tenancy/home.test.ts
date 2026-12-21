import { describe, expect, it } from "vitest";
import { landingForMemberships, homeForAccountType, homePathFor, isBusinessReadPath, isPublicPath, modeForAccountType, safeNext } from "./home";

describe("homeForAccountType", () => {
  it("sends an accountant to the firm home and a business owner to the summary", () => {
    expect(modeForAccountType("accountant")).toBe("firm");
    expect(homeForAccountType("accountant")).toBe("/clients");
    expect(modeForAccountType("business")).toBe("business");
    expect(homeForAccountType("business")).toBe("/business-summary");
  });

  it("treats a missing or unknown account type as own business, like the profile trigger", () => {
    for (const value of [undefined, null, "", "admin", "Accountant"]) {
      expect(homeForAccountType(value)).toBe("/business-summary");
    }
  });
});

describe("homePathFor", () => {
  it("returns the home page of each mode", () => {
    expect(homePathFor("firm")).toBe("/clients");
    expect(homePathFor("business")).toBe("/business-summary");
    expect(homePathFor("owner")).toBe("/summary");
    expect(homePathFor("admin")).toBe("/users");
  });

  it("falls back to the default mode for a missing or unknown cookie", () => {
    expect(homePathFor(undefined)).toBe("/clients");
    expect(homePathFor("auditor")).toBe("/clients");
    expect(homePathFor("")).toBe("/clients");
  });
});

describe("isPublicPath", () => {
  it("opens the website, the auth pages and the email links", () => {
    for (const path of [
      "/", "/kycu", "/regjistrohu", "/harruat-fjalekalimin", "/fjalekalim-i-ri", "/auth/confirm",
      "/privatesia", "/kushtet", "/per-kontabiliste", "/per-biznese", "/cmimet", "/maintenance", "/ndihme", "/ndihme/hapat-e-pare",
    ]) {
      expect(isPublicPath(path)).toBe(true);
    }
  });

  it("keeps every app page closed, including look-alikes", () => {
    for (const path of [
      "/clients", "/business-summary", "/journal", "/settings", "/kycu-x", "/auth", "/components",
      "/privatesia-extra", "/privatesia/child", "/kushtet-extra", "/kushtet/child",
      "/per-kontabiliste-extra", "/per-kontabiliste/child", "/per-biznese-extra", "/per-biznese/child",
      "/cmimet-extra", "/cmimet/child", "/kontakt", "/ndihme-extra", "/maintenance-status", "/maintenance/child",
    ]) {
      expect(isPublicPath(path)).toBe(false);
    }
  });

  it("does not use public legal pages as sign-in return destinations", () => {
    expect(safeNext("/privatesia")).toBeUndefined();
    expect(safeNext("/kushtet")).toBeUndefined();
    expect(safeNext("/per-kontabiliste")).toBeUndefined();
    expect(safeNext("/ndihme")).toBeUndefined();
    expect(safeNext("/maintenance")).toBeUndefined();
  });
});

describe("safeNext", () => {
  it("allows a page of the app, with its query", () => {
    expect(safeNext("/journal")).toBe("/journal");
    // An invitation link (#234) is a page of the app, so sign-in and sign-up can send the person back to it.
    expect(safeNext(`/ftesa/${"ab".repeat(32)}?si=owner`)).toBe(`/ftesa/${"ab".repeat(32)}?si=owner`);
    expect(safeNext("/sales/42?tab=open")).toBe("/sales/42?tab=open");
  });

  it("refuses anything that could leave the app or loop back to a form", () => {
    for (const next of ["https://evil.example", "//evil.example", "/\\evil.example", "journal", "", "/kycu", "/regjistrohu?mode=business", "/", 42, undefined]) {
      expect(safeNext(next)).toBeUndefined();
    }
    expect(safeNext(`/${"a".repeat(600)}`)).toBeUndefined();
  });
});

it("lets only #109 read-only pages show their own sign-in message", () => {
  expect(isBusinessReadPath("/business-summary")).toBe(true);
  expect(isBusinessReadPath("/chart-of-accounts")).toBe(true);
  expect(isBusinessReadPath("/sales/10900000-0000-0000-0000-000000000001")).toBe(true);
  expect(isBusinessReadPath("/sales/new")).toBe(false);
  expect(isBusinessReadPath("/today")).toBe(false);
  expect(isBusinessReadPath("/sales-archive")).toBe(false);
  expect(isBusinessReadPath("/sales/partner-id/edit")).toBe(false);
  expect(safeNext("/business-summary")).toBe("/business-summary");
});

describe("landingForMemberships", () => {
  it("routes only a verified platform admin without memberships to Users", () => {
    expect(landingForMemberships("business", [], true)).toEqual({ mode: "admin", path: "/users" });
    expect(landingForMemberships("business", [{ role: "owner" }], true).mode).toBe("owner");
    expect(landingForMemberships("business", null, true).mode).toBe("business");
  });

  it.each(["accountant", "business"] as const)("opens CEO mode for owner-only memberships (%s)", (accountType) => {
    expect(landingForMemberships(accountType, [{ role: "owner" }, { role: "owner" }]))
      .toEqual({ mode: "owner", path: "/summary" });
  });

  it("keeps the existing landing for mixed, empty and unavailable memberships", () => {
    expect(landingForMemberships("accountant", [{ role: "owner" }, { role: "admin" }]))
      .toEqual({ mode: "firm", path: "/clients" });
    expect(landingForMemberships("business", [{ role: "accountant" }]))
      .toEqual({ mode: "business", path: "/business-summary" });
    expect(landingForMemberships("business", []))
      .toEqual({ mode: "business", path: "/kompania-e-re" });
    expect(landingForMemberships("business", null))
      .toEqual({ mode: "business", path: "/business-summary" });
    expect(landingForMemberships("accountant", []))
      .toEqual({ mode: "firm", path: "/clients" });
  });
});
