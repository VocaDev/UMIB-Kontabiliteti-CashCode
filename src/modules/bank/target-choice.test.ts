import { expect, it } from "vitest";
import { accountGroups, owedExactly, type AccountTarget } from "./target-choice";

const wages: AccountTarget = { id: "a4110", code: "4110", name: "Pagat e pagueshme", type: "liability", owed: "798.50" };
const pension: AccountTarget = { id: "a4310", code: "4310", name: "Kontributet", type: "liability", owed: "90.00" };
const loan: AccountTarget = { id: "a4610", code: "4610", name: "Kredi", type: "liability" };
const gross: AccountTarget = { id: "a6100", code: "6100", name: "Pagat bruto", type: "expense" };
const sales: AccountTarget = { id: "a7020", code: "7020", name: "Shërbime", type: "revenue" };
const all = [wages, pension, loan, gross, sales];
const line = (amount: string) => ({ bookingDate: "2026-10-31", amount });
const codes = (amount: string) => accountGroups(all, line(amount)).map(({ group, accounts }) => [group, ...accounts.map((a) => a.code)]);

it("puts what is still owed before the expenses for money out: paying the wages isn't a second expense", () => {
  expect(codes("-798.50")).toEqual([["owed", "4110", "4310"], ["expense", "6100"], ["other", "4610"], ["revenue", "7020"]]);
  expect(codes("50.00")).toEqual([["revenue", "7020"], ["other", "4110", "4310", "4610"], ["expense", "6100"]]);
});

it("proposes the one account that is owed exactly the line's amount, and guesses nothing else", () => {
  expect(owedExactly(all, line("-798.50"))).toBe(wages);
  expect(owedExactly(all, line("-798.49"))).toBeNull();
  expect(owedExactly(all, line("798.50"))).toBeNull();
  expect(owedExactly([...all, { ...pension, id: "x", owed: "798.50" }], line("-798.50"))).toBeNull();
});
