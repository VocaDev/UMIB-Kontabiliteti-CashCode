import { describe, expect, it } from "vitest";
import {
  accountItem, addDays, aging, cashForecast, groupItems, lateAmount, monthItems, partnerItems, sumItems, vatItems, type OpenItem, type PartnerRow,
} from "./open-items";

const c = BigInt;
const invoice = (id: string, partnerId: string, amount: number, dueDate: string | null = null) =>
  ({ id, partnerId, name: partnerId.toUpperCase(), number: `F-${id}`, dueDate, amount: c(amount) });
const partner = (partnerId: string | null, balance: number, invoiced = 0, opening = 0, accountId = "ar"): PartnerRow =>
  ({ accountId, partnerId, name: partnerId?.toUpperCase() ?? null, opening: c(opening), balance: c(balance), invoiced: c(invoiced) });
const short = (items: OpenItem[]) => items.map((row) => [row.kind, row.name ?? row.month?.month ?? null, Number(row.amount)]);
const today = "2026-12-21";

describe("partnerItems (#219)", () => {
  it("lists 421.52 where the lists showed 21.52: the balance from before Kontix gets its own line", () => {
    const items = partnerItems([invoice("1", "hotel", 2152)], [partner("hotel", 2152, 2152), partner(null, 40000, 0, 40000)], "ar", c(42152));
    expect(short(items)).toEqual([["invoice", "HOTEL", 2152], ["opening", null, 40000]]);
    expect(sumItems(items)).toBe(c(42152));
    expect(items[1].settles).toBe(true);
  });

  it("lists an approved bill with no invoice row by its supplier's name (106.20)", () => {
    expect(short(partnerItems([], [partner("drini", 10620)], "ar", c(10620)))).toEqual([["balance", "DRINI", 10620]]);
  });

  it("splits what has no partner: payments settle the opening balance first", () => {
    expect(short(partnerItems([], [partner(null, 11000, 0, 8000)], "ar", c(11000)))).toEqual([["opening", null, 8000], ["noPartner", null, 3000]]);
    expect(short(partnerItems([], [partner(null, 5000, 0, 8000)], "ar", c(5000)))).toEqual([["opening", null, 5000]]);
  });

  it("still adds up when a payment was booked without its invoice or a customer paid too much", () => {
    const items = partnerItems([invoice("1", "hotel", 10000)], [partner("hotel", 4000, 10000), partner("bar", -500)], "ar", c(3500));
    expect(short(items)).toEqual([["invoice", "HOTEL", 10000], ["unmatched", null, -6500]]);
    expect(sumItems(items)).toBe(c(3500));
  });

  it("names what has no partner by its account when that says more, such as a sold machine on 2430", () => {
    const sold = { ...partner(null, 70000, 0, 0, "other"), name: "Të arkëtueshme të tjera" };
    expect(short(partnerItems([], [sold], "ar", c(70000)))).toEqual([["account", "Të arkëtueshme të tjera", 70000]]);
  });

  it("marks what is owed abroad, so \"Paguaj\" can settle that account (#330)", () => {
    const owed = [{ ...partner(null, 20000, 0, 0, "x4020"), name: "Furnitorët e huaj" }, partner("drini", 5000, 0, 0, "ap")];
    expect(partnerItems([], owed, "ap", c(25000), "x4020").map((row) => [row.name, row.abroad])).toEqual([["Furnitorët e huaj", true], ["DRINI", undefined]]);
    expect(partnerItems([], owed, "ap", c(25000))[0].abroad).toBeUndefined();
  });

  it("offers no action on another account, such as foreign customers", () => {
    expect(partnerItems([], [partner("wien", 900, 0, 0, "foreign")], "ar", c(900))[0].settles).toBe(false);
  });
});

describe("monthItems and vatItems", () => {
  const month = (m: number, amount: number, dueDate: string) => ({ month: { year: 2026, month: m }, amount: c(amount), dueDate });
  it("gives the balance to the newest months and leaves the rest without a month", () => {
    const months = [month(11, 4700, "2026-12-15"), month(10, 4700, "2026-11-15")];
    expect(short(monthItems("wage_tax", c(4700), months))).toEqual([["wage_tax", 11, 4700]]);
    expect(short(monthItems("wage_tax", c(6000), months))).toEqual([["wage_tax", 10, 1300], ["wage_tax", 11, 4700]]);
    expect(short(monthItems("wage_tax", c(10000), months))).toEqual([["wage_tax", null, 600], ["wage_tax", 10, 4700], ["wage_tax", 11, 4700]]);
    expect(monthItems("wages", c(-5), months)).toEqual([]);
  });

  it("shows a month's VAT until its payment is in the books", () => {
    const november = { ...month(11, 10000, "2026-12-20"), amount: c(10000) };
    expect(short(vatItems(c(10000), [november]))).toEqual([["vat", 11, 10000]]);
    expect(vatItems(c(0), [november])).toEqual([]);
  });

  it("doesn't let this month's credit lower last month's VAT", () => {
    // Before the credit is carried by the server (amount below zero), and after (#384).
    expect(short(vatItems(c(7000), [month(12, -3000, "2027-01-20"), month(11, 10000, "2026-12-20")]))).toEqual([["vat", 11, 10000]]);
    expect(short(vatItems(c(7000), [
      { ...month(12, 0, "2027-01-20"), result: c(-3000), creditBefore: c(0) },
      { ...month(11, 10000, "2026-12-20"), result: c(10000), creditBefore: c(0) },
    ]))).toEqual([["vat", 11, 10000]]);
  });

  it("asks for the amount after last month's credit, also when that credit is older than the months read", () => {
    const december = { ...month(12, 2000, "2027-01-20"), result: c(5000), creditBefore: c(3000) };
    expect(short(vatItems(c(2000), [december, { ...month(11, 0, "2026-12-20"), result: c(-3000), creditBefore: c(0) }]))).toEqual([["vat", 12, 2000]]);
    expect(short(vatItems(c(2000), [december]))).toEqual([["vat", 12, 2000]]);
  });
});

describe("aging, groups and the forecast", () => {
  const rows = partnerItems([
    invoice("1", "a", 100, "2026-12-21"), invoice("2", "a", 200, "2026-12-20"), invoice("3", "b", 400, "2026-11-21"),
    invoice("4", "b", 800, "2026-11-20"), invoice("5", "c", 1600, "2026-10-21"), invoice("6", "d", 3200, "2027-01-21"), invoice("7", "e", 6400),
  ], [], "ar", c(12700));

  it("puts each date in its bucket, on the edges too", () => {
    expect(aging(rows, today)).toEqual({ notDue: c(3300), to30: c(600), to60: c(800), over60: c(1600), noDate: c(6400) });
    expect(lateAmount(rows, today)).toBe(c(3000));
  });

  it("gives each partner one row, overdue first by the oldest date, then the largest", () => {
    expect(groupItems(rows, today).map((g) => [g.first.name, Number(g.amount), g.count, g.dueDate, g.late])).toEqual([
      ["C", 1600, 1, "2026-10-21", true], ["B", 1200, 2, "2026-11-20", true], ["A", 300, 2, "2026-12-20", true],
      ["E", 6400, 1, null, false], ["D", 3200, 1, "2027-01-21", false],
    ]);
  });

  it("counts money in only with a date, and debts without one as payable any day", () => {
    const payables = [
      ...partnerItems([invoice("p", "keds", 5000)], [], "ap", c(5000)),
      ...monthItems("pension", c(8000), [{ month: { year: 2026, month: 11 }, amount: c(8000), dueDate: "2026-12-15" }]),
      ...vatItems(c(900), [{ month: { year: 2026, month: 12 }, amount: c(900), dueDate: "2027-01-20" }]),
      accountItem("4610", "Kredi", c(70000)),
    ];
    const forecast = cashForecast(c(20000), rows, payables, today);
    expect(forecast.until).toBe("2027-01-20");
    expect(short(forecast.moneyIn).map(([, , amount]) => amount)).toEqual([1600, 800, 400, 200, 100]);
    expect(short(forecast.moneyOut)).toEqual([["pension", 11, 8000], ["vat", 12, 900], ["invoice", "KEDS", 5000]]);
    expect(forecast.result).toBe(c(20000 + 3100 - 13900));
    expect([forecast.lateIn, forecast.leftOutIn, forecast.leftOutOut]).toEqual([c(3000), c(9600), c(70000)]);
  });

  it("lowers the money in by a payment that was booked without its invoice", () => {
    const receivables = partnerItems([invoice("1", "hotel", 10000, "2026-12-30")], [partner("hotel", 3500, 10000)], "ar", c(3500));
    expect(cashForecast(c(0), receivables, [], today).result).toBe(c(3500));
  });

  it("adds days over a month and a year", () => {
    expect([addDays("2026-12-21", 30), addDays("2027-03-01", -1)]).toEqual(["2027-01-20", "2027-02-28"]);
  });
});
