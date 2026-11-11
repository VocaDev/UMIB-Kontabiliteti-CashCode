import { describe, expect, it } from "vitest";
import { homePathFor } from "./home";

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
