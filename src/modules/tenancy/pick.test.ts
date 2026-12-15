// #226: which company a request works in, for own business and for the freelance accountant.
import { describe, expect, it } from "vitest";
import { pickMembership } from "./pick";

const member = (id: string, role: "admin" | "accountant" | "owner") => ({ role, company: { id, name: id } });
const furra = member("furra", "accountant");
const market = member("market", "admin");
const kafe = member("kafe", "owner");
const all = [kafe, furra, market];

describe("pickMembership in freelance mode", () => {
  it("opens the client in the cookie, among the companies where the user is admin or accountant", () => {
    expect(pickMembership(all, "firm", undefined, "market")).toEqual({ memberships: [furra, market], membership: market });
  });

  it("falls back to the first client for an unknown or missing cookie", () => {
    expect(pickMembership(all, "firm", undefined, "someone-else")?.membership).toBe(furra);
    expect(pickMembership(all, "firm", undefined, undefined)?.membership).toBe(furra);
  });

  it("never opens a company the user only owns, even when the cookie names it", () => {
    expect(pickMembership(all, "firm", undefined, "kafe")?.membership).toBe(furra);
    expect(pickMembership([kafe], "firm", undefined, "kafe")).toBeNull();
  });

  it("has nothing to open for a user with no membership", () => {
    expect(pickMembership([], "firm", undefined, "furra")).toBeNull();
  });

  it("ignores the own-business switcher's choice", () => {
    expect(pickMembership(all, "firm", "market", "furra")?.membership).toBe(furra);
  });
});

describe("pickMembership in the other modes (unchanged)", () => {
  it("takes the company picked in the switcher, owners included, else the first", () => {
    expect(pickMembership(all, "business", "kafe", "market")).toEqual({ memberships: all, membership: kafe });
    expect(pickMembership(all, "owner", "nobody", undefined)?.membership).toBe(kafe);
    expect(pickMembership([], "business", undefined, undefined)).toBeNull();
  });
});
