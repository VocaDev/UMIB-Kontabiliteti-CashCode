// An .xlsx file with one sheet: a ZIP of six small XML parts, written here so no package is needed.
// It takes the same rows as the CSV. Money never becomes a number in JavaScript: the decimal text
// ("1180.00") goes into a number cell as it is, and Excel shows it with 2 decimals.
import { crc32, deflateRawSync } from "node:zlib";

const AMOUNT = /^-?\d+\.\d{2}$/;
const EXCEL_DIGITS = 15; // Excel keeps 15 digits of a number. A longer amount stays text, so it stays exact.
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELATIONSHIPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escape = (value: string) => value
  .replace(/[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu, "")
  .replace(/_(?=x[0-9A-Fa-f]{4}_)/g, "_x005F_") // Excel would read "_x0041_" as the letter A
  .replace(/[&<>"]/g, (character) => ENTITIES[character]);

/** 0 → A, 25 → Z, 26 → AA. */
function columnName(index: number): string {
  return (index >= 26 ? columnName(Math.floor(index / 26) - 1) : "") + String.fromCharCode(65 + (index % 26));
}

function cell(value: string, reference: string, isAmount: boolean): string {
  if (value === "") return "";
  if (isAmount) {
    if (!AMOUNT.test(value)) throw new RangeError(`Not an amount in cell ${reference}`);
    if (value.replace(/\D/g, "").replace(/^0+/, "").length <= EXCEL_DIGITS) return `<c r="${reference}" s="1"><v>${value}</v></c>`;
  }
  return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${escape(value)}</t></is></c>`;
}

/** Heading rows above the data (always text), and the cells joined in them, such as "A3:F3". */
export type Heading = { rows: number; merges: string[] };

function sheet(rows: string[][], moneyFrom: number, heading: Heading): string {
  // A reduce, not Math.max(...rows): a long journal has more rows than a call can take arguments.
  // A tall heading, such as ATK's, has whole sentences in it: there the data gives the width.
  const measured = rows.slice(heading.rows > 1 ? heading.rows : 0);
  const width = (column: number) => Math.min(60, measured.reduce((widest, row) => Math.max(widest, (row[column]?.length ?? 0) + 3), 10));
  const columns = rows[0].map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="${width(i)}" customWidth="1"/>`);
  const body = rows.map((row, r) => `<row r="${r + 1}">${row
    // The header is always text, also above a money column.
    .map((value, c) => cell(value, `${columnName(c)}${r + 1}`, r >= heading.rows && c >= moneyFrom)).join("")}</row>`);
  return `${XML}<worksheet xmlns="${MAIN}"><cols>${columns.join("")}</cols><sheetData>${body.join("")}</sheetData>${heading.merges.length
    ? `<mergeCells count="${heading.merges.length}">${heading.merges.map((ref) => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells>` : ""}</worksheet>`;
}

function parts(sheetName: string, rows: string[][], moneyFrom: number, heading: Heading): [string, string][] {
  const name = escape(sheetName.replace(/[[\]:*?/\\]/g, "-").slice(0, 31));
  return [
    ["[Content_Types].xml", `${XML}<Types xmlns="${PACKAGE}/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + `<Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/>`
      + `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TYPE}.worksheet+xml"/>`
      + `<Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/></Types>`],
    ["_rels/.rels", `${XML}<Relationships xmlns="${PACKAGE}/relationships">`
      + `<Relationship Id="rId1" Type="${RELATIONSHIPS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${XML}<workbook xmlns="${MAIN}" xmlns:r="${RELATIONSHIPS}">`
      + `<sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${XML}<Relationships xmlns="${PACKAGE}/relationships">`
      + `<Relationship Id="rId1" Type="${RELATIONSHIPS}/worksheet" Target="worksheets/sheet1.xml"/>`
      + `<Relationship Id="rId2" Type="${RELATIONSHIPS}/styles" Target="styles.xml"/></Relationships>`],
    // Cell style 1 is number format 4, "#,##0.00". The two fills are the ones Excel expects to find.
    ["xl/styles.xml", `${XML}<styleSheet xmlns="${MAIN}">`
      + '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>'
      + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
      + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
      + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      + '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
      + '<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>'
      + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ["xl/worksheets/sheet1.xml", sheet(rows, moneyFrom, heading)],
  ];
}

const DOS_DATE = 0x21; // 1.1.1980: a fixed date, so the same books give the same file

function zip(files: [string, string][]): Buffer {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [path, content] of files) {
    const name = Buffer.from(path, "utf8");
    const data = Buffer.from(content, "utf8");
    const packed = deflateRawSync(data);
    // Version 2.0, no flags, deflate, time 0, date, CRC, both sizes, the length of the name, no extra field.
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(20, 0);
    shared.writeUInt16LE(8, 4);
    shared.writeUInt16LE(DOS_DATE, 8);
    shared.writeUInt32LE(crc32(data), 10);
    shared.writeUInt32LE(packed.length, 14);
    shared.writeUInt32LE(data.length, 18);
    shared.writeUInt16LE(name.length, 22);
    const header = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), shared, name]);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    shared.copy(entry, 6);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, name);
    local.push(header, packed);
    offset += header.length + packed.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

/** `rows` as the CSV has them, the header first. From column `moneyFrom` on, every cell below the header is an amount. */
export function toXlsx(sheetName: string, rows: string[][], moneyFrom: number, heading: Heading = { rows: 1, merges: [] }): Buffer {
  return zip(parts(sheetName, rows, moneyFrom, heading));
}
