import { describe, expect, it } from "vitest";
import { sumCents } from "../../lib/money";
import { buildOpeningLines, capitalCents, openingErrorKey, parseOpening, type OpeningAccounts } from "./opening";
import { BANK, CASH, COMPANY, PAYABLES, RECEIVABLES, uid } from "./test-data";

const CAPITAL = uid(99);
const ACCOUNTS: OpeningAccounts = { bank: BANK, cash: CASH, receivables: RECEIVABLES, payables: PAYABLES, capital: CAPITAL };
const cents = (n: number) => BigInt(n);
const amounts = (bank = 0, cash = 0, receivables = 0, payables = 0) => ({
  bank: cents(bank), cash: cents(cash), receivables: cents(receivables), payables: cents(payables),
});
const sides = (lines: { debit: string; credit: string }[]) => ({
  debit: sumCents(lines.map((l) => l.debit)), credit: sumCents(lines.map((l) => l.credit)),
});

describe("buildOpeningLines", () => {
  it("bank 5 000 + cash 500 credits capital 5 500", () => {
    const built = buildOpeningLines(amounts(500000, 50000), ACCOUNTS);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.data.map((l) => [l.accountId, l.debit, l.credit])).toEqual([
      [BANK, "5000.00", "0.00"],
      [CASH, "500.00", "0.00"],
      [CAPITAL, "0.00", "5500.00"],
    ]);
  });

  it("puts payables on the credit side and capital takes the difference", () => {
    const built = buildOpeningLines(amounts(100000, 0, 25050, 40000), ACCOUNTS);
    if (!built.ok) throw new Error("expected lines");
    expect(built.data.find((l) => l.accountId === PAYABLES)).toMatchObject({ debit: "0.00", credit: "400.00" });
    expect(built.data.find((l) => l.accountId === CAPITAL)).toMatchObject({ debit: "0.00", credit: "850.50" });
    const { debit, credit } = sides(built.data);
    expect(debit).toBe(credit);
  });

  it("debits capital when the business owes more than it has", () => {
    const built = buildOpeningLines(amounts(10000, 0, 0, 30000), ACCOUNTS);
    if (!built.ok) throw new Error("expected lines");
    expect(built.data.find((l) => l.accountId === CAPITAL)).toMatchObject({ debit: "200.00", credit: "0.00" });
    const { debit, credit } = sides(built.data);
    expect(debit).toBe(credit);
  });

  it("adds no capital line when receivables and payables cancel out", () => {
    const built = buildOpeningLines(amounts(0, 0, 70000, 70000), ACCOUNTS);
    if (!built.ok) throw new Error("expected lines");
    expect(built.data).toHaveLength(2);
    expect(built.data.some((l) => l.accountId === CAPITAL)).toBe(false);
  });

  it("refuses an input with nothing above zero", () => {
    expect(buildOpeningLines(amounts(), ACCOUNTS)).toEqual({ ok: false, code: "noAmounts" });
  });

  it("stays exact with cents that a float would lose", () => {
    const built = buildOpeningLines(amounts(10, 20, 30, 0), ACCOUNTS); // 0.10 + 0.20 + 0.30
    if (!built.ok) throw new Error("expected lines");
    expect(built.data.at(-1)).toMatchObject({ accountId: CAPITAL, credit: "0.60" });
  });

  it("gives every line one side only, no VAT and no partner", () => {
    const built = buildOpeningLines(amounts(1, 2, 3, 4), ACCOUNTS);
    if (!built.ok) throw new Error("expected lines");
    for (const l of built.data) {
      expect((l.debit === "0.00") !== (l.credit === "0.00")).toBe(true);
      expect(l).toMatchObject({ partnerId: null, vatCodeId: null, vatRole: null });
    }
  });
});

describe("capitalCents", () => {
  it("is what the business has minus what it owes", () => {
    expect(capitalCents(amounts(500000, 50000, 10000, 20000))).toBe(cents(540000));
    expect(capitalCents(amounts(0, 0, 0, 5000))).toBe(cents(-5000));
  });
});

describe("parseOpening", () => {
  const form = (over: Record<string, unknown> = {}) => ({
    companyId: COMPANY, description: "Gjendja fillestare", amounts: { bank: "5000.00", cash: "500", receivables: null, payables: "" }, ...over,
  });

  it("reads amounts into cents and treats empty as zero", () => {
    expect(parseOpening(form())).toEqual({
      ok: true, data: { companyId: COMPANY, description: "Gjendja fillestare", amounts: amounts(500000, 50000, 0, 0) },
    });
  });

  it("rejects a bad amount with KX007", () => {
    for (const bank of ["-5", "1.234", "abc", "5,00", 5000]) {
      expect(parseOpening(form({ amounts: { bank } }))).toEqual({ ok: false, code: "KX007" });
    }
  });

  it("rejects a missing company or description", () => {
    expect(parseOpening(form({ companyId: "x" }))).toEqual({ ok: false, code: "invalid" });
    expect(parseOpening(form({ description: "  " }))).toEqual({ ok: false, code: "invalid" });
    expect(parseOpening(null)).toEqual({ ok: false, code: "invalid" });
  });
});

describe("openingErrorKey", () => {
  it("uses its own keys for the two new codes and the ledger ones for the rest", () => {
    expect(openingErrorKey("exists")).toBe("opening.error.exists");
    expect(openingErrorKey("noAmounts")).toBe("opening.error.noAmounts");
    expect(openingErrorKey("KX004")).toBe("ledger.error.KX004");
  });
});
