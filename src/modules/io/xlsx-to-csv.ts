// A bank's Excel statement (.xlsx) as the CSV the import job reads. An .xlsx is a ZIP of small XML files, and the
// browser can unpack those itself, so no package is needed and the server still reads only CSV.
// Only the first sheet, only its values: a formula gives the value Excel saved with it. The old .xls isn't a ZIP.

/** Thrown when the file isn't an .xlsx this can read. The person gets one sentence: save it as CSV. */
export class NotXlsx extends Error {}

const MAX_UNPACKED = 60 * 1024 * 1024; // a 10 MB file that unpacks to gigabytes is refused, not read
const MAX_CELLS = 400_000;
const MAX_ROW = 100_000;

async function inflate(packed: Uint8Array): Promise<Uint8Array> {
  const reader = new Blob([packed as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_UNPACKED) {
      await reader.cancel();
      throw new NotXlsx("too large");
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}

/** The text files inside the ZIP, read through its central directory, as Excel does. */
function openZip(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new NotXlsx("no directory");
  const entries = new Map<string, { method: number; start: number; size: number }>();
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new NotXlsx("bad directory");
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    entries.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)), {
      method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true),
      start: local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return async (name: string): Promise<string | null> => {
    const entry = entries.get(name);
    if (!entry) return null;
    const packed = bytes.subarray(entry.start, entry.start + entry.size);
    if (entry.method !== 0 && entry.method !== 8) throw new NotXlsx("unknown packing");
    return new TextDecoder().decode(entry.method === 0 ? packed : await inflate(packed));
  };
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescapeXml = (text: string) => text
  .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (whole, code: string) => {
    if (code[0] !== "#") return NAMED[code.toLowerCase()];
    const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  });
const attribute = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
/** Every <t> of a string item, so a cell with two fonts is still one text. The phonetic hints (<rPh>) aren't text. */
const texts = (xml: string) => [...xml.replace(/<(\w+:)?rPh\b[\s\S]*?<\/(\w+:)?rPh>/g, "").matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)]
  .map((m) => unescapeXml(m[1])).join("");

/** Which cell styles show a date: the built-in date formats, or a format of its own with a day or a year in it. */
function dateStyles(styles: string | null): Set<number> {
  const found = new Set<number>();
  if (!styles) return found;
  const custom = new Map([...styles.matchAll(/<(?:\w+:)?numFmt\s[^>]*>/g)].map(([tag]) =>
    [Number(attribute(tag, "numFmtId")), unescapeXml(attribute(tag, "formatCode") ?? "")]));
  const isDate = (id: number) => (id >= 14 && id <= 17) || id === 22
    || /[dy]/i.test((custom.get(id) ?? "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, ""));
  const cells = /<(?:\w+:)?cellXfs\b[\s\S]*?<\/(?:\w+:)?cellXfs>/.exec(styles)?.[0] ?? "";
  [...cells.matchAll(/<(?:\w+:)?xf\b[^>]*>/g)].forEach(([tag], i) => {
    if (isDate(Number(attribute(tag, "numFmtId")))) found.add(i);
  });
  return found;
}

/** Excel's day number as an ISO date. Day 60 is 29.02.1900, a day that never was; no statement is that old. */
function isoDate(value: string, from1904: boolean): string {
  const days = Math.floor(Number(value)) + (from1904 ? 1462 : 0);
  return days > 60 && days < 2_958_466 ? new Date(Date.UTC(1899, 11, 30 + days)).toISOString().slice(0, 10) : value;
}

/**
 * The number as Excel shows it. Excel saves 118.3 as 118.29999999999999 and shows its 15 significant digits, so the
 * same is done here, on the text only: no sum is made. Three decimals get a fourth, or the job would read 1.234 as 1 234.
 */
function numberText(value: string): string {
  if (!/^-?\d+(\.\d+)?(E[+-]?\d+)?$/i.test(value)) return value;
  if (/^-?\d+$/.test(value)) return value;
  const shown = Number(Number(value).toPrecision(15));
  if (Number.isInteger(shown) || /e/i.test(String(shown))) return shown.toFixed(0);
  const [whole, decimals] = String(shown).split(".");
  return `${whole}.${decimals.length === 1 ? `${decimals}0` : decimals.length === 3 ? `${decimals}0` : decimals}`;
}

/** "AB12" → 27. */
const columnOf = (reference: string) => [...(/^[A-Z]+/.exec(reference)?.[0] ?? "")]
  .reduce((column, letter) => column * 26 + letter.charCodeAt(0) - 64, 0) - 1;

async function firstSheet(read: ReturnType<typeof openZip>) {
  const workbook = await read("xl/workbook.xml");
  if (!workbook) throw new NotXlsx("no workbook");
  const from1904 = /date1904="(1|true)"/.test(workbook);
  const id = attribute(/<(?:\w+:)?sheet\s[^>]*>/.exec(workbook)?.[0] ?? "", "r:id");
  const relations = (await read("xl/_rels/workbook.xml.rels")) ?? "";
  const target = [...relations.matchAll(/<(?:\w+:)?Relationship\s[^>]*>/g)].map(([tag]) => tag)
    .find((tag) => attribute(tag, "Id") === id);
  const path = attribute(target ?? "", "Target") ?? "worksheets/sheet1.xml";
  const sheet = await read(path.startsWith("/") ? path.slice(1) : `xl/${path}`);
  if (!sheet) throw new NotXlsx("no sheet");
  return { sheet, from1904 };
}

export async function xlsxRows(file: ArrayBuffer): Promise<string[][]> {
  const read = openZip(new Uint8Array(file));
  const { sheet, from1904 } = await firstSheet(read);
  const strings = [...((await read("xl/sharedStrings.xml")) ?? "").matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>|<(?:\w+:)?si\/>/g)]
    .map((m) => texts(m[1] ?? ""));
  const dates = dateStyles(await read("xl/styles.xml"));
  const rows: string[][] = [];
  let count = 0;
  for (const [, line, body] of sheet.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const row: string[] = [];
    // A row with nothing in it isn't in the file at all, so its number says where the next one stands.
    const number = Number(attribute(line, "r") ?? rows.length + 1);
    if (!(number <= MAX_ROW)) throw new NotXlsx("too many rows");
    while (rows.length < number - 1) rows.push([]);
    for (const [, tag, inner = ""] of (body ?? "").matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      if (++count > MAX_CELLS) throw new NotXlsx("too many cells");
      const type = attribute(tag, "t");
      const value = unescapeXml(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(inner)?.[1] ?? "");
      const reference = attribute(tag, "r");
      const column = reference ? columnOf(reference) : row.length;
      if (column < 0 || column > 16_383) throw new NotXlsx("bad cell");
      while (row.length < column) row.push("");
      row[column] = type === "s" ? strings[Number(value)] ?? "" : type === "inlineStr" ? texts(inner)
        : type === "str" || type === "b" || type === "e" ? value : type === "d" ? value.slice(0, 10)
          : value && dates.has(Number(attribute(tag, "s") ?? "0")) ? isoDate(value, from1904) : numberText(value);
    }
    rows.push(row);
  }
  return rows;
}

const quoted = (cell: string) => (/[";\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell);

/** The first sheet as CSV with ";". The rows stay where they were, so "row 7" in the preview is row 7 in Excel. */
export async function xlsxToCsv(file: ArrayBuffer): Promise<string> {
  const rows = await xlsxRows(file);
  if (!rows.some((row) => row.some((cell) => cell.trim()))) throw new NotXlsx("empty");
  // A line break inside a cell would move every row under it.
  return rows.map((row) => row.map((cell) => quoted(cell.replace(/\s*[\r\n]+\s*/g, " "))).join(";")).join("\r\n");
}

/** The file to send: an .xlsx becomes a .csv of the same name, anything else goes as it is. */
export async function asCsvFile(file: File): Promise<File> {
  if (!/\.xlsx$/i.test(file.name)) return file;
  return new File([await xlsxToCsv(await file.arrayBuffer())], file.name.replace(/\.xlsx$/i, ".csv"), { type: "text/csv" });
}
