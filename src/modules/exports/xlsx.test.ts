import { crc32, inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { toXlsx } from "./xlsx";
import { unzip } from "./xlsx-read.test-helper";

describe("xlsx", () => {
  const rows = [
    ["Kodi", "Llogaria", "Debi"],
    ["0010", "Klientët \"A & B\" <ç>", "1180.00"],
    ["", "=1+1", "-18.50"],
  ];

  it("is a ZIP with the five parts of a workbook, each with a correct checksum", () => {
    const parts = unzip(toXlsx("Libri", rows, 2));
    expect([...parts.keys()]).toEqual(["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml",
      "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml"]);
    for (const part of parts.values()) expect(crc32(part.data)).toBe(part.crc);
  });

  it("writes an amount as a number cell with the same digits as the text, shown with 2 decimals", () => {
    const parts = unzip(toXlsx("Libri", rows, 2));
    const sheet = parts.get("xl/worksheets/sheet1.xml")!.data.toString("utf8");
    expect(sheet).toContain('<c r="C2" s="1"><v>1180.00</v></c>');
    expect(sheet).toContain('<c r="C3" s="1"><v>-18.50</v></c>');
    // Number format 4 is Excel's "#,##0.00".
    expect(parts.get("xl/styles.xml")!.data.toString("utf8")).toContain('<xf numFmtId="4"');
  });

  it("keeps text cells as text: leading zeros, Albanian letters, XML characters and no formula", () => {
    const sheet = unzip(toXlsx("Libri", rows, 2)).get("xl/worksheets/sheet1.xml")!.data.toString("utf8");
    expect(sheet).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">0010</t></is></c>');
    expect(sheet).toContain("Klientët &quot;A &amp; B&quot; &lt;ç&gt;");
    expect(sheet).toContain('<c r="B3" t="inlineStr"><is><t xml:space="preserve">=1+1</t></is></c>');
    expect(sheet).not.toContain("<f>");
    // The header is text even above a money column, and an empty cell is left out.
    expect(sheet).toContain('<c r="C1" t="inlineStr">');
    expect(sheet).not.toContain('r="A3"');
  });

  it("keeps an amount too long for Excel's 15 digits as text, so no cent is lost", () => {
    const sheet = unzip(toXlsx("x", [["Debi"], ["12345678901234.56"], ["1234567890123.45"]], 0))
      .get("xl/worksheets/sheet1.xml")!.data.toString("utf8");
    expect(sheet).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">12345678901234.56</t></is></c>');
    expect(sheet).toContain('<c r="A3" s="1"><v>1234567890123.45</v></c>');
  });

  it("refuses text in a money column", () => {
    expect(() => toXlsx("x", [["Debi"], ["1,180.00"]], 0)).toThrow(RangeError);
    expect(() => toXlsx("x", [["Debi"], ["1180"]], 0)).toThrow(RangeError);
  });

  it("drops characters XML can't hold, and names the sheet the way Excel allows", () => {
    const parts = unzip(toXlsx("bilanci/vërtetues: [shumë i gjatë për një fletë Excel]", [["a\u0000b\u000Bc_x0041_"]], 1));
    expect(parts.get("xl/worksheets/sheet1.xml")!.data.toString("utf8")).toContain(">abc_x005F_x0041_<");
    const name = /<sheet name="([^"]*)"/.exec(parts.get("xl/workbook.xml")!.data.toString("utf8"))![1];
    expect(name.length).toBeLessThanOrEqual(31);
    expect(name).not.toMatch(/[[\]:*?/\\]/);
  });

  it("names columns past Z", () => {
    const sheet = unzip(toXlsx("x", [Array(28).fill("a")], 28)).get("xl/worksheets/sheet1.xml")!.data.toString("utf8");
    expect(sheet).toContain('r="Z1"');
    expect(sheet).toContain('r="AA1"');
    expect(sheet).toContain('r="AB1"');
  });

  it("can be inflated by any ZIP reader", () => {
    const file = toXlsx("x", rows, 2);
    expect(file.readUInt32LE(0)).toBe(0x04034b50);
    const nameLength = file.readUInt16LE(26);
    expect(inflateRawSync(file.subarray(30 + nameLength, 30 + nameLength + file.readUInt32LE(18))).toString("utf8"))
      .toContain("<Types ");
  });
});
