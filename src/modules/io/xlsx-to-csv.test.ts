// A bank's Excel statement becomes the CSV the import job reads.
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { toXlsx } from "../exports/xlsx";
import { asCsvFile, NotXlsx, xlsxRows, xlsxToCsv } from "./xlsx-to-csv";

/** A small ZIP, as a bank's program writes it: only what the reader uses. */
function zip(files: Record<string, string>, stored = false): ArrayBuffer {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [path, content] of Object.entries(files)) {
    const name = Buffer.from(path);
    const data = stored ? Buffer.from(content) : deflateRawSync(Buffer.from(content));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(stored ? 0 : 8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    parts.push(local, name, data);
    directory.push(entry, name);
    offset += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(offset, 16);
  const all = Buffer.concat([...parts, ...directory, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.byteLength) as ArrayBuffer;
}
const bytes = (file: Buffer) => file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;

const statement = (sheet: string) => ({
  "xl/workbook.xml": '<workbook><sheets><sheet name="Lëvizjet" sheetId="4" r:id="rId7"/><sheet name="Tjetër" sheetId="1" r:id="rId1"/></sheets></workbook>',
  "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Target="worksheets/sheet9.xml" Id="rId7"/></Relationships>',
  "xl/sharedStrings.xml": "<sst><si><t>Data</t></si><si><r><t>Përsh</t></r><r><t>krimi</t></r></si><si><t>Shuma</t></si><si><t>Gjendja</t></si><si><t>Qira &amp; rryma; tetor</t></si></sst>",
  "xl/styles.xml": '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="dd\\.mm\\.yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00\\ [$€-1]"/></numFmts>'
    + '<cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="14"/></cellXfs></styleSheet>',
  "xl/worksheets/sheet1.xml": "<worksheet><sheetData><row><c><v>1</v></c></row></sheetData></worksheet>",
  "xl/worksheets/sheet9.xml": `<worksheet><sheetData>${sheet}</sheetData></worksheet>`,
});
const HEADER = '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>';

describe("a statement saved by Excel", () => {
  it("reads the first sheet of the book, with its dates, amounts and texts", async () => {
    const file = zip(statement(`${HEADER}<row r="2"><c r="A2" s="1"><v>46300</v></c><c r="B2" t="s"><v>4</v></c><c r="C2" s="2"><v>-300</v></c><c r="D2" s="2"><f>D1+C2</f><v>818.29999999999995</v></c></row>`));
    expect(await xlsxToCsv(file)).toBe('Data;Përshkrimi;Shuma;Gjendja\r\n2026-10-05;"Qira & rryma; tetor";-300;818.30');
  });

  it("keeps an empty row and an empty cell where they were", async () => {
    const file = zip(statement(`${HEADER}<row r="2"/><row r="4"><c r="A4" s="3"><v>46301.75</v></c><c r="C4"><v>12.5</v></c><c r="D4"/></row>`), true);
    expect(await xlsxRows(file)).toEqual([["Data", "Përshkrimi", "Shuma", "Gjendja"], [], [], ["2026-10-06", "", "12.50", ""]]);
  });

  it("never lets three decimals look like thousands, and shows what Excel shows", async () => {
    const cells = ["1.234", "0.1", "1180.5", "0.30000000000000004", "1.1E3", "2604123456789"];
    const file = zip(statement(`<row>${cells.map((v) => `<c><v>${v}</v></c>`).join("")}</row>`));
    expect(await xlsxRows(file)).toEqual([["1.2340", "0.10", "1180.50", "0.30", "1100", "2604123456789"]]);
  });

  it("reads a file Kontix itself wrote", async () => {
    const rows = [["Data", "Përshkrimi", "Shuma"], ["05.10.2026", 'Dyqani "Drini" <1>', "1180.25"], ["06.10.2026", "", "-0.50"]];
    expect(await xlsxRows(bytes(toXlsx("Ekstrakti", rows, 2)))).toEqual(rows);
  });
});

describe("a file that isn't one", () => {
  it("is refused with one error, never half read", async () => {
    const refused = [new TextEncoder().encode("Data;Shuma").buffer as ArrayBuffer, new ArrayBuffer(0), zip({ "word/document.xml": "<w/>" }),
      zip(statement("")), zip({ ...statement(HEADER), "xl/worksheets/sheet9.xml": "" })];
    for (const file of refused) await expect(xlsxToCsv(file)).rejects.toBeInstanceOf(NotXlsx);
  });
});

describe("the file that is sent", () => {
  it("is the CSV under the same name, and a CSV goes as it is", async () => {
    const xlsx = new File([zip(statement(HEADER))], "ProCredit tetor.XLSX");
    const sent = await asCsvFile(xlsx);
    expect([sent.name, sent.type, await sent.text()]).toEqual(["ProCredit tetor.csv", "text/csv", "Data;Përshkrimi;Shuma;Gjendja"]);
    const csv = new File(["Data;Shuma"], "tetor.csv");
    expect(await asCsvFile(csv)).toBe(csv);
  });
});
