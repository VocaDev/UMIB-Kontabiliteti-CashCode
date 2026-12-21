import { expect, it } from "vitest";
import { menuPages, type Mode } from "./nav-config";
import { blockedShortcut, destinations } from "./shortcuts";

it("maps each G pair in the firm menu", () => {
  expect(Object.fromEntries(destinations("firm"))).toEqual({
    h: "clients", a: "approve", j: "journal", i: "invoices", b: "reconciliation", t: "vat", r: "reports",
  });
});

it("blocks keys inside fields and dialogs", () => {
  expect(blockedShortcut({ closest: (selector: string) => selector.includes("input") }, false)).toBe(true);
  expect(blockedShortcut(null, true)).toBe(true);
  expect(blockedShortcut(null, false)).toBe(false);
});

it.each<Mode>(["firm", "business", "owner", "admin"])("never opens a hidden page in %s", (mode) => {
  for (const [, page] of destinations(mode)) expect(menuPages(mode)).toContain(page);
  expect(destinations("admin")).toEqual([["h", "users"]]);
});
