import { describe, expect, it } from "vitest";
import type { Chart, getJournal } from "../ledger/queries";
import { ATK_HEADINGS } from "./atk-headings";
import { atkVatBook, journalRows, trialBalanceRows, vatBookRows, type VatBookRow } from "./books";
import { amount, atkDate, csvResponse, text, toCsv } from "./csv";

const october = { year: 2026, month: 10 };
const labels = { date: "Data", entryNo: "Nr.", description: "Përshkrimi", accountCode: "Kodi", account: "Llogaria",
  debit: "Debi", credit: "Kredi", opening: "Saldo fillestare", closing: "Saldo përfundimtare", total: "Gjithsej" };

describe("csv", () => {
  it("writes UTF-8 with a BOM, CRLF lines and quotes only where needed", () => {
    expect(toCsv([["a", "b,c"], ["Dardania \"Sh.p.k.\"", "ë\nç"]]))
      .toBe("\uFEFFa,\"b,c\"\r\n\"Dardania \"\"Sh.p.k.\"\"\",\"ë\nç\"\r\n");
  });

  it("writes dates as DD.MM.YYYY and refuses anything else", () => {
    expect(atkDate("2026-10-05")).toBe("05.10.2026");
    expect(() => atkDate("5.10.2026")).toThrow(RangeError);
  });

  it("writes amounts exactly, with a dot and 2 decimals", () => {
    expect([amount("100"), amount("-18.5"), amount("0"), amount(BigInt(123456789012345))])
      .toEqual(["100.00", "-18.50", "0.00", "1234567890123.45"]);
    expect(() => amount("1e3")).toThrow(RangeError);
  });

  it("keeps a text cell that starts like a formula as text", () => {
    expect(["=SUM(A1)", "+1", "-x", "@me", "Shitje"].map(text)).toEqual(["'=SUM(A1)", "'+1", "'-x", "'@me", "Shitje"]);
    expect(text(null)).toBe("");
  });

  it("also neutralises a formula after a ; or a tab, where a spreadsheet could start a new cell", () => {
    expect(text("X;=1+1;")).toBe("X;'=1+1;");
    expect(text("X; =1+1")).toBe("X; '=1+1");
    expect(text("a\t+b\t@c")).toBe("a\t'+b\t'@c");
    expect(text("Shitje; tetor")).toBe("Shitje; tetor");
    expect(text("=a;-b")).toBe("'=a;'-b");
    // Quoted as well, so a ; or tab separated spreadsheet keeps the cell whole.
    expect(toCsv([[text("X;=1+1;"), "a\tb", "c"]])).toBe("﻿\"X;'=1+1;\",\"a\tb\",c\r\n");
  });

  it("sends a CSV download that no cache keeps, with an ASCII file name", async () => {
    const response = csvResponse("\uFEFFa\r\n", "libri-i-shitjeve-2026-10.csv");
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="libri-i-shitjeve-2026-10.csv"');
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(csvResponse("", "bilanci vërtetues\".csv").headers.get("content-disposition"))
      .toBe('attachment; filename="bilanci-v-rtetues-.csv"');
  });
});

describe("VAT books", () => {
  const sale: VatBookRow = { entry_date: "2026-10-05", document_no: "SH-2026-0001", partner_name: "Klienti Alfa",
    partner_nui: "810000001", partner_vat_number: "330000001", c12: "100.00", k1: "18.00", c30: "18.00" };

  it("has ATK's columns in ATK's order", () => {
    expect(vatBookRows("sales", [sale], october)[0]).toEqual(["1", "2", "3", "4", "5", "9", "10a", "10b", "10c", "10",
      "11", "12", "16", "20", "24", "28", "K1", "14", "18", "22", "26", "K2", "30"]);
    expect(vatBookRows("purchases", [], october)[0]).toEqual(["1", "2", "3", "4", "5", "31", "32", "33", "34", "35",
      "39", "43", "47", "53", "57", "61", "65", "K1", "37", "41", "45", "49", "51", "55", "59", "63", "K2", "67"]);
  });

  it("writes a row with its date, document, partner and every amount in its column", () => {
    expect(vatBookRows("sales", [sale], october)[1]).toEqual(["05.10.2026", "SH-2026-0001", "Klienti Alfa", "810000001",
      "330000001", "0.00", "0.00", "0.00", "0.00", "0.00", "0.00", "100.00", "0.00", "0.00", "0.00", "0.00", "18.00",
      "0.00", "0.00", "0.00", "0.00", "0.00", "18.00"]);
  });

  it("writes a Storno as negative amounts", () => {
    const storno = { ...sale, document_no: "RK-2026-0006", c12: "-100.00", k1: "-18.00", c30: "-18.00" };
    const row = vatBookRows("sales", [storno], october)[1];
    expect([row[11], row[16], row[22]]).toEqual(["-100.00", "-18.00", "-18.00"]);
  });

  it("writes ATK's 0 row for an empty month", () => {
    const rows = vatBookRows("sales", [], october);
    expect(rows).toHaveLength(2);
    expect(rows[1].slice(0, 5)).toEqual(["31.10.2026", "", "", "0", ""]);
    expect(rows[1].slice(5).every((cell) => cell === "0.00")).toBe(true);
    expect(vatBookRows("purchases", [], { year: 2026, month: 2 })[1][0]).toBe("28.02.2026");
  });

  it("uses ATK's special code when the partner has no NUI", () => {
    const foreign = { ...sale, partner_nui: null, partner_vat_number: null, c12: "0" };
    expect(vatBookRows("sales", [{ ...foreign, c28: "100.00" }], october)[1][3]).toBe("6");
    expect(vatBookRows("sales", [{ ...foreign, c11: "200.00" }], october)[1][3]).toBe("3");
    expect(vatBookRows("sales", [{ ...foreign, c10a: "30.00" }], october)[1][3]).toBe("2");
    expect(vatBookRows("sales", [{ ...foreign, c12: "100.00" }], october)[1][3]).toBe("");
    expect(vatBookRows("purchases", [{ ...foreign, c35: "500.00" }], october)[1][3]).toBe("8");
    expect(vatBookRows("purchases", [{ ...foreign, c65: "100.00", k1: "18.00" }], october)[1][3]).toBe("11");
    expect(vatBookRows("purchases", [{ ...foreign, c61: "-10.00" }], october)[1][3]).toBe("9");
    expect(vatBookRows("purchases", [{ ...foreign, c63: "-5.00" }], october)[1][3]).toBe("10");
    expect(vatBookRows("sales", [{ ...foreign, c24: "10.00" }], october)[1][3]).toBe("4");
    expect(vatBookRows("sales", [{ ...foreign, c26: "5.00" }], october)[1][3]).toBe("5");
    expect(vatBookRows("sales", [{ ...sale, c28: "100.00" }], october)[1][3]).toBe("810000001");
  });
});

describe("journal and trial balance", () => {
  it("writes one row per journal line", () => {
    const account = (code: string, name_sq: string, name_en: string | null) => ({ code, name_sq, name_en });
    const entries = [{
      id: "e1", entry_no: "RK-2026-0001", entry_date: "2026-10-05", description: "=Shitje, tetor", source: "manual",
      reversal_of: null, reversedBy: null, reversalOf: null, totalDebit: BigInt(11800), totalCredit: BigInt(11800),
      lines: [
        { lineNo: 1, account: account("2410", "Klientët vendorë", "Domestic customers"), debit: BigInt(11800), credit: BigInt(0) },
        { lineNo: 2, account: account("7010", "Shitja e produkteve", null), debit: BigInt(0), credit: BigInt(11800) },
      ],
    }] as unknown as Awaited<ReturnType<typeof getJournal>>;
    expect(journalRows(entries, "en", labels)).toEqual([
      ["Data", "Nr.", "Përshkrimi", "Kodi", "Llogaria", "Debi", "Kredi"],
      ["05.10.2026", "RK-2026-0001", "'=Shitje, tetor", "2410", "Domestic customers", "118.00", "0.00"],
      ["05.10.2026", "RK-2026-0001", "'=Shitje, tetor", "7010", "Shitja e produkteve", "0.00", "118.00"],
    ]);
  });

  it("writes every account with a balance or a movement, and totals that balance", () => {
    const balance = (code: string, opening: number, debit: number, credit: number) => ({
      id: code, code, type: "asset", nameSq: `Llogaria ${code}`, nameEn: `Account ${code}`,
      opening: BigInt(opening), debit: BigInt(debit), credit: BigInt(credit), closing: BigInt(opening + debit - credit),
    });
    const chart = { hasMovements: true, balances: [
      balance("2610", 50000, 11800, 0), balance("3100", -50000, 0, 0), balance("4720", 0, 0, 1800),
      balance("6400", 0, 0, 0), balance("7010", 0, 0, 10000),
    ] } as unknown as Chart;
    expect(trialBalanceRows(chart, "sq", labels)).toEqual([
      ["Kodi", "Llogaria", "Saldo fillestare", "Debi", "Kredi", "Saldo përfundimtare"],
      ["2610", "Llogaria 2610", "500.00", "118.00", "0.00", "618.00"],
      ["3100", "Llogaria 3100", "-500.00", "0.00", "0.00", "-500.00"],
      ["4720", "Llogaria 4720", "0.00", "0.00", "18.00", "-18.00"],
      ["7010", "Llogaria 7010", "0.00", "0.00", "100.00", "-100.00"],
      ["Gjithsej", "", "0.00", "118.00", "118.00", "0.00"],
    ]);
  });
});

describe("the VAT books in ATK's own layout", () => {
  it("has ATK's box number above every column of the book, so no amount sits under another heading", () => {
    for (const book of ["sales", "purchases"] as const) {
      const csv = vatBookRows(book, [], october);
      const boxes = ATK_HEADINGS[book].rows[2].slice(6).map((box) => box.replace(/^\[([^\]]+)\].*$/, "$1").replace(/ /g, ""));
      expect(boxes).toEqual(csv[0].slice(5));
      const sheet = atkVatBook(book, csv);
      expect(sheet.heading.rows).toBe(3);
      expect(new Set(sheet.rows.map((row) => row.length))).toEqual(new Set([csv[0].length + 1]));
      expect(sheet.rows.slice(3).map((row) => row[0])).toEqual(["1"]);
    }
  });
});
