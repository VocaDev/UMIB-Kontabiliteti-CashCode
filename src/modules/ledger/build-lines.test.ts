import { describe, expect, it } from "vitest";
import { sumCents } from "../../lib/money";
import { buildLines, checkVat, resolveVat, type PlainEntry, type PostingAccounts } from "./build-lines";
import type { DraftLineInput } from "./schema";
import {
  BANK, CASH, EXPENSE, IN_18, IN_8, NO_VAT, OTHER_EXPENSE, OUT_18, PARTNER, PAYABLES, RECEIVABLES, REVENUE,
  VAT_CODES, VAT_IN, VAT_OUT, VAT_RATES, uid,
} from "./test-data";

const vat = resolveVat(VAT_CODES, VAT_RATES, "2026-11-18");
const accounts: PostingAccounts = {
  cash: CASH, bank: BANK, payables: PAYABLES, receivables: RECEIVABLES, vat_input: VAT_IN, vat_output: VAT_OUT,
};
const purchase = (over: Partial<PlainEntry> = {}): PlainEntry => ({
  direction: "in", amount: "118.00", paidBy: "cash", categoryAccountId: EXPENSE, vatCodeId: IN_18, partnerId: null, description: "Qiraja", ...over,
});

function lines(entry: PlainEntry): DraftLineInput[] {
  const built = buildLines(entry, accounts, vat);
  if (!built.ok) throw new Error(`not built: ${built.code}`);
  return built.lines;
}
const brief = (ls: DraftLineInput[]) => ls.map((l) => [l.accountId, l.debit, l.credit, l.vatRole]);

describe("resolveVat", () => {
  it("reads the rate valid on the date, as hundredths of a percent", () => {
    expect(vat.get(IN_18)?.rate).toBe(BigInt(1800));
    expect(vat.get(IN_8)?.rate).toBe(BigInt(800));
    expect(vat.get(NO_VAT)?.rate).toBe(BigInt(0));
  });

  it("takes the newest rate that is valid, and none before it starts", () => {
    const rates = [
      { code: "standard", rate: 18, valid_from: "2015-09-01", valid_to: "2026-12-31" },
      { code: "standard", rate: "19.5", valid_from: "2027-01-01", valid_to: null },
    ];
    expect(resolveVat(VAT_CODES, rates, "2026-11-18").get(IN_18)?.rate).toBe(BigInt(1800));
    expect(resolveVat(VAT_CODES, rates, "2027-02-01").get(IN_18)?.rate).toBe(BigInt(1950));
    expect(resolveVat(VAT_CODES, rates, "2010-01-01").get(IN_18)?.rate).toBeNull();
  });
});

describe("buildLines", () => {
  it("cash purchase with 18 % VAT: net, VAT and the total, balanced", () => {
    expect(brief(lines(purchase()))).toEqual([
      [EXPENSE, "100.00", "0.00", "base"],
      [VAT_IN, "18.00", "0.00", "tax"],
      [CASH, "0.00", "118.00", null],
    ]);
  });

  it("bank purchase without VAT: two lines, no VAT fields", () => {
    const ls = lines(purchase({ vatCodeId: null, paidBy: "bank", amount: "45.5" }));
    expect(brief(ls)).toEqual([
      [EXPENSE, "45.50", "0.00", null],
      [BANK, "0.00", "45.50", null],
    ]);
    expect(ls.every((l) => l.vatCodeId === null)).toBe(true);
  });

  it("not paid yet: every line carries the supplier, the payable too, and VAT is split", () => {
    const ls = lines(purchase({ paidBy: "unpaid", partnerId: PARTNER, vatCodeId: IN_8, amount: "108.00" }));
    expect(brief(ls)).toEqual([
      [EXPENSE, "100.00", "0.00", "base"],
      [VAT_IN, "8.00", "0.00", "tax"],
      [PAYABLES, "0.00", "108.00", null],
    ]);
    expect(ls.map((l) => l.partnerId)).toEqual([PARTNER, PARTNER, PARTNER]);
  });

  it("paid at once: the supplier is still on every line, so the purchase book shows it", () => {
    for (const paidBy of ["cash", "bank"] as const) {
      const ls = lines(purchase({ paidBy, partnerId: PARTNER }));
      expect(brief(ls)).toEqual([
        [EXPENSE, "100.00", "0.00", "base"],
        [VAT_IN, "18.00", "0.00", "tax"],
        [paidBy === "cash" ? CASH : BANK, "0.00", "118.00", null],
      ]);
      expect(ls.map((l) => l.partnerId)).toEqual([PARTNER, PARTNER, PARTNER]);
    }
  });

  it("a sale paid at once carries the customer on every line; without a partner no line has one", () => {
    const sale = lines(purchase({ direction: "out", categoryAccountId: REVENUE, vatCodeId: OUT_18, paidBy: "bank", partnerId: PARTNER }));
    expect(sale.map((l) => l.partnerId)).toEqual([PARTNER, PARTNER, PARTNER]);
    expect(lines(purchase({ partnerId: null })).every((l) => l.partnerId === null)).toBe(true);
  });

  it("a sale goes the other way: receivable, revenue, output VAT", () => {
    const ls = lines(purchase({ direction: "out", categoryAccountId: REVENUE, vatCodeId: OUT_18, paidBy: "unpaid", partnerId: PARTNER }));
    expect(brief(ls)).toEqual([
      [REVENUE, "0.00", "100.00", "base"],
      [VAT_OUT, "0.00", "18.00", "tax"],
      [RECEIVABLES, "118.00", "0.00", null],
    ]);
  });

  it("a VAT code with a 0 rate keeps the code on the line and adds no VAT line", () => {
    const ls = lines(purchase({ vatCodeId: NO_VAT, amount: "50.00" }));
    expect(brief(ls)).toEqual([
      [EXPENSE, "50.00", "0.00", "base"],
      [CASH, "0.00", "50.00", null],
    ]);
  });

  it("rounds to the cent and always balances, with a VAT within 0,01 € of net times rate", () => {
    for (const code of [IN_18, IN_8]) {
      for (let cents = 1; cents <= 3000; cents++) {
        const amount = `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
        const ls = lines(purchase({ amount, vatCodeId: code }));
        expect(sumCents(ls.map((l) => l.debit))).toBe(sumCents(ls.map((l) => l.credit)));
        expect(checkVat(ls, vat)).toBe(true);
      }
    }
    // 0,10 € at 18 %: net 0,08 and VAT 0,02 (not 0,0847 and 0,0153).
    expect(brief(lines(purchase({ amount: "0.10" })))).toEqual([
      [EXPENSE, "0.08", "0.00", "base"],
      [VAT_IN, "0.02", "0.00", "tax"],
      [CASH, "0.00", "0.10", null],
    ]);
  });

  it("is exact above 2^53 cents, so no amount passes through Number()", () => {
    const ls = lines(purchase({ vatCodeId: null, amount: "9007199254740993.01" }));
    expect(ls[0].debit).toBe("9007199254740993.01");
    expect(ls[1].credit).toBe("9007199254740993.01");
  });

  it.each(["0", "0.00", "-5", "abc", "1,5", "1.234", ""])("rejects the amount %j with KX007", (amount) => {
    expect(buildLines(purchase({ amount }), accounts, vat)).toEqual({ ok: false, code: "KX007" });
  });

  it("needs the posting accounts and the category's account (KX003)", () => {
    expect(buildLines(purchase({ paidBy: "bank" }), { ...accounts, bank: undefined }, vat)).toEqual({ ok: false, code: "KX003" });
    expect(buildLines(purchase(), { ...accounts, vat_input: undefined }, vat)).toEqual({ ok: false, code: "KX003" });
    expect(buildLines(purchase({ categoryAccountId: "" }), accounts, vat)).toEqual({ ok: false, code: "KX003" });
  });

  it("refuses a VAT code that does not fit the direction, or that does not exist", () => {
    expect(buildLines(purchase({ vatCodeId: OUT_18 }), accounts, vat)).toEqual({ ok: false, code: "vat" });
    expect(buildLines(purchase({ vatCodeId: uid(99) }), accounts, vat)).toEqual({ ok: false, code: "vat" });
  });
});

describe("checkVat", () => {
  const base = (accountId: string, debit: string): DraftLineInput => ({
    accountId, partnerId: null, debit, credit: "0.00", description: null, vatCodeId: IN_18, vatRole: "base",
  });
  const tax = (debit: string): DraftLineInput => ({ ...base(VAT_IN, debit), vatRole: "tax" });

  it("accepts the exact VAT and a difference of 0,01 €, rejects 0,02 €", () => {
    expect(checkVat([base(EXPENSE, "100.00"), tax("18.00")], vat)).toBe(true);
    expect(checkVat([base(EXPENSE, "100.00"), tax("18.01")], vat)).toBe(true);
    expect(checkVat([base(EXPENSE, "100.00"), tax("17.99")], vat)).toBe(true);
    expect(checkVat([base(EXPENSE, "100.00"), tax("18.02")], vat)).toBe(false);
    expect(checkVat([base(EXPENSE, "100.00"), tax("20.00")], vat)).toBe(false);
  });

  it("rejects a base with no VAT line, and a code that does not exist", () => {
    expect(checkVat([base(EXPENSE, "100.00")], vat)).toBe(false);
    expect(checkVat([base(EXPENSE, "100.00")], new Map())).toBe(false);
  });

  it("adds up several base lines of one code before it compares", () => {
    expect(checkVat([base(EXPENSE, "50.00"), base(OTHER_EXPENSE, "50.00"), tax("18.00")], vat)).toBe(true);
  });

  it("ignores lines without VAT", () => {
    const plain: DraftLineInput = { ...base(CASH, "10.00"), vatCodeId: null, vatRole: null };
    expect(checkVat([plain], vat)).toBe(true);
  });
});

describe("rent with the tax held back (#392)", () => {
  const TAX = uid(77);
  const withhold = { accountId: TAX, rate: BigInt(900) };

  it("9% of the net goes to ATK's account, and the landlord gets the rest", () => {
    expect(brief(lines(purchase({ amount: "354.00", paidBy: "bank", withhold })))).toEqual([
      [EXPENSE, "300.00", "0.00", "base"], [VAT_IN, "54.00", "0.00", "tax"], [BANK, "0.00", "327.00", null], [TAX, "0.00", "27.00", null],
    ]);
    expect(brief(lines(purchase({ amount: "300.00", vatCodeId: null, withhold })))).toEqual([
      [EXPENSE, "300.00", "0.00", null], [CASH, "0.00", "273.00", null], [TAX, "0.00", "27.00", null],
    ]);
  });

  it("balances for any amount, and a tax under half a cent adds no empty line", () => {
    for (const amount of ["0.05", "0.06", "1.00", "33.33", "250.01", "999.99", "1234.56"]) {
      const ls = lines(purchase({ amount, withhold }));
      expect(sumCents(ls.map((l) => l.debit))).toBe(sumCents(ls.map((l) => l.credit)));
      expect(ls.every((l) => l.debit !== l.credit)).toBe(true);
    }
  });

  it("never touches a sale", () => {
    expect(lines(purchase({ direction: "out", categoryAccountId: REVENUE, vatCodeId: OUT_18, withhold })).some((l) => l.accountId === TAX)).toBe(false);
  });
});
