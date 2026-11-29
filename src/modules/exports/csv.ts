// CSV files as ATK's EDI and spreadsheets read them: UTF-8 with a BOM (so Excel shows ë and ç),
// comma-separated, CRLF line ends, dates DD.MM.YYYY and amounts with a dot and 2 decimals.
import { fromCents, toCents, type MoneyInput } from "../../lib/money";

const BOM = "\uFEFF";

/**
 * A text cell that a spreadsheet shows as text, never runs. A formula character (= + - @) gets a ' in
 * front at the start, and also right after a ; or a tab (spaces between allowed): a spreadsheet that
 * splits on those would start a new cell there.
 */
export function text(value: string | null | undefined): string {
  const cell = (value ?? "").replace(/([;\t\r\n])(\s*)([=+\-@])/g, "$1$2'$3");
  return /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell;
}

/** "1234.5" or cents → "1234.50". Exact: never a float. */
export const amount = (value: MoneyInput) => fromCents(toCents(value));

/** "2026-10-05" → "05.10.2026". */
export function atkDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) throw new RangeError(`Invalid date: "${isoDate}"`);
  return `${match[3]}.${match[2]}.${match[1]}`;
}

// A cell with a comma, ; or tab is quoted too, so a spreadsheet that splits on ; or tab keeps it whole.
const quote = (cell: string) => (/[",;\t\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell);

export function toCsv(rows: string[][]): string {
  return BOM + rows.map((row) => row.map(quote).join(",")).join("\r\n") + "\r\n";
}

/** The download. The file name is ASCII only, so every browser keeps it. */
export function downloadResponse(body: BodyInit, contentType: string, fileName: string): Response {
  return new Response(body, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${fileName.replace(/[^A-Za-z0-9._-]/g, "-")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

export const csvResponse = (body: string, fileName: string) => downloadResponse(body, "text/csv; charset=utf-8", fileName);
