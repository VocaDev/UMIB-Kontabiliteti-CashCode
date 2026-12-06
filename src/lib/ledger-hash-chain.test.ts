import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ledgerCanonicalText } from "./ledger-hash";

const head = { companyId: "c1", seq: 3, entryNo: "RK-3", entryDate: "2026-10-05", description: "Rent", prevHash: "abc" };
const line = (overrides: Record<string, unknown> = {}) => ({ lineNo: 1, accountCode: "2610", debit: "100.00", credit: "0.00", ...overrides });

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** A chain of entries, one per amount: each entry's text ends with the hash of the one before. */
function chain(amounts: string[]): string[] {
  const hashes: string[] = [];
  let prevHash = "0".repeat(64);
  amounts.forEach((amount, i) => {
    const text = ledgerCanonicalText({ ...head, seq: i + 1, entryNo: `RK-${i + 1}`, prevHash }, [
      line({ debit: amount, credit: "0.00" }),
      line({ lineNo: 2, accountCode: "7010", debit: "0.00", credit: amount }),
    ]);
    prevHash = sha256(text);
    hashes.push(prevHash);
  });
  return hashes;
}

describe("ledgerCanonicalText", () => {
  it("No lines: header only", () => {
    expect(ledgerCanonicalText(head, [])).toBe("v2|c1|3|RK-3|2026-10-05|Rent|-|abc");
  });

  it("Two lines", () => {
    const expected = [
      "v2|c1|3|RK-3|2026-10-05|Rent|-|abc",
      "L|1|2610|100.00|0.00|-|-|-",
      "L|2|7010|0.00|100.00|-|-|-",
    ].join("\n");
    expect(ledgerCanonicalText(head, [line(), line({ lineNo: 2, accountCode: "7010", debit: "0.00", credit: "100.00" })])).toBe(expected);
  });

  it("With partner and VAT", () => {
    const txt = ledgerCanonicalText(head, [line({ partnerId: "p1", vatCode: "standard", vatRole: "tax" })]);
    expect(txt.split("\n")[1]).toBe("L|1|2610|100.00|0.00|p1|standard|tax");
  });

  it("With null partner, VAT code and VAT role", () => {
    const txt = ledgerCanonicalText(head, [line({ partnerId: null, vatCode: null, vatRole: null })]);
    expect(txt.split("\n")[1]).toBe("L|1|2610|100.00|0.00|-|-|-");
  });

  it("A reversal", () => {
    expect(ledgerCanonicalText({ ...head, reversalOf: "RK-1" }, [])).toBe("v2|c1|3|RK-3|2026-10-05|Rent|RK-1|abc");
  });

  it("Escaping in the description", () => {
    const a = ledgerCanonicalText({ ...head, description: "a|b" }, []);
    expect(a).toBe("v2|c1|3|RK-3|2026-10-05|a\\|b|-|abc");
    const b = ledgerCanonicalText({ ...head, description: "a\\b" }, []);
    expect(b).toBe("v2|c1|3|RK-3|2026-10-05|a\\\\b|-|abc");
    const c = ledgerCanonicalText({ ...head, description: "a\nb" }, []);
    expect(c).toBe("v2|c1|3|RK-3|2026-10-05|a\\nb|-|abc");
  });

  it("A description with newlines stays on one line", () => {
    const txt = ledgerCanonicalText({ ...head, description: "one\ntwo\nthree" }, [line()]).split("\n");
    expect(txt.length).toBe(2);
  });

  it("Any change changes the text", () => {
    const base = ledgerCanonicalText(head, [line()]);
    const changes = [
      ledgerCanonicalText(head, [{ ...line(), debit: "100.01" }]),
      ledgerCanonicalText(head, [{ ...line(), accountCode: "2650" }]),
    ];
    changes.forEach((c) => expect(c).not.toBe(base));
    expect(ledgerCanonicalText(head, [line()])).toBe(base);
  });
});

describe("a hash chain built on ledgerCanonicalText", () => {
  it("identical input gives identical hashes", () => {
    const h = chain(["10.00", "20.00", "30.00"]);
    expect(h).toEqual(chain(["10.00", "20.00", "30.00"]));
  });

  it("altering the middle entry changes later hashes", () => {
    const original = chain(["10.00", "20.00", "30.00"]);
    const altered = chain(["10.00", "20.01", "30.00"]);
    expect(original[0]).toBe(altered[0]);
    expect(original[1]).not.toBe(altered[1]);
    expect(original[2]).not.toBe(altered[2]);
  });

  it("altering the first entry changes all hashes", () => {
    const original = chain(["10.00", "20.00", "30.00"]);
    const altered = chain(["10.01", "20.00", "30.00"]);
    for (let i = 0; i < original.length; i++) {
      expect(original[i]).not.toBe(altered[i]);
    }
  });
});
