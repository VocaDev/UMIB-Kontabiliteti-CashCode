// The posting date guard (notes/product-spec.md, section 3). Pure logic, so it can be tested.
// Months are "YYYY-MM", days are ISO "YYYY-MM-DD". The open and sealed months come from the server.

export type SealedMonth = { month: string; sealedBy: string };

export type PostingDateContext = {
  /** Today, as an ISO date. */
  today: string;
  openMonths: string[];
  sealedMonths: SealedMonth[];
};

export type PostingDateCheck =
  /** Current open month: nothing special. */
  | { kind: "ok"; date: string }
  /** An earlier month that is still open: allowed, with a warning about VAT. */
  | { kind: "previous"; date: string; month: string }
  /** Next month: allowed, with a warning that it goes into the future period. */
  | { kind: "future"; date: string; month: string }
  /** A sealed month: blocked. Suggests a reversal and the first open day. */
  | { kind: "sealed"; date: string; month: string; sealedBy: string; firstOpenDay: string | null }
  /** Wrong year: blocked, with "Did you mean ...?". */
  | { kind: "wrongYear"; date: string; suggestion: string }
  /** Further ahead, or an earlier month that isn't open: blocked. */
  | { kind: "outOfRange"; date: string }
  /** Not a real date: blocked. */
  | { kind: "invalid" };

export const BLOCKED_KINDS = ["sealed", "wrongYear", "outOfRange", "invalid"] as const;

export function isPostingAllowed(check: PostingDateCheck): boolean {
  return !(BLOCKED_KINDS as readonly string[]).includes(check.kind);
}

const pad = (n: number) => String(n).padStart(2, "0");

function isRealDate(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1) return false;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d <= days;
}

/** Reads "20.10.2026", "20/10/2026", "20-10-2026" or "2026-10-20". Returns an ISO date or null. */
export function parseDateInput(text: string): string | null {
  const s = text.trim();
  let y: number, m: number, d: number;
  const local = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(s);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (local) [d, m, y] = [Number(local[1]), Number(local[2]), Number(local[3])];
  else if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else return null;
  return isRealDate(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : null;
}

/** "2026-10-20" → "20.10.2026", the format people read. */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

export function checkPostingDate(text: string, ctx: PostingDateContext): PostingDateCheck {
  const date = parseDateInput(text);
  if (!date) return { kind: "invalid" };

  const month = date.slice(0, 7);
  const current = ctx.today.slice(0, 7);
  const open = new Set(ctx.openMonths);

  const sealed = ctx.sealedMonths.find((s) => s.month === month);
  if (sealed) {
    const later = ctx.openMonths.filter((m) => m > month).sort();
    return {
      kind: "sealed",
      date,
      month,
      sealedBy: sealed.sealedBy,
      firstOpenDay: later.length ? `${later[0]}-01` : null,
    };
  }
  const next = addMonths(current, 1);
  const postable = (m: string) => (m <= current && open.has(m)) || m === next;

  if (month === current && open.has(month)) return { kind: "ok", date };
  if (month < current && open.has(month)) return { kind: "previous", date, month };
  if (month === next) return { kind: "future", date, month };

  // Wrong year: suggest the same day in this year, but only when that day could be posted.
  const currentYear = current.slice(0, 4);
  if (date.slice(0, 4) !== currentYear) {
    const suggestion = parseDateInput(`${currentYear}${date.slice(4)}`);
    if (suggestion && postable(suggestion.slice(0, 7))) return { kind: "wrongYear", date, suggestion };
  }
  return { kind: "outOfRange", date };
}
