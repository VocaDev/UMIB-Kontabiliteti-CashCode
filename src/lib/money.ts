// Money helpers. Amounts are exact and never a float.
// Values travel as integer cents (bigint) or as decimal strings from the database ("1234.56").

/** The one place that defines how amounts look. The thousands separator is not final (issue #54). */
export const MONEY_FORMAT = {
  thousands: "\u00A0", // non-breaking space: 1 234,56. Use "." here if the team picks a dot.
  decimal: ",",
  minus: "\u2212", // a real minus sign, not a hyphen
  empty: "\u2013", // shown for a missing amount
} as const;

export type MoneyInput = bigint | string;

const HUNDRED = BigInt(100);
const ZERO = BigInt(0);
const DECIMAL_RE = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;

/** Parses a database decimal string ("1234.5") or passes cents through. Throws on anything else. */
export function toCents(value: MoneyInput): bigint {
  if (typeof value === "bigint") return value;
  const m = DECIMAL_RE.exec(value.trim());
  if (!m) throw new RangeError(`Invalid money value: "${value}"`);
  const cents = BigInt(m[2]) * HUNDRED + BigInt((m[3] ?? "").padEnd(2, "0"));
  return m[1] ? -cents : cents;
}

/** Back to the database text form ("1234.56"), for sending an amount to the server. */
export function fromCents(cents: bigint): string {
  const negative = cents < ZERO;
  const abs = negative ? -cents : cents;
  const fraction = (abs % HUNDRED).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${(abs / HUNDRED).toString()}.${fraction}`;
}

/** Exact sum, for totals rows. */
export function sumCents(values: MoneyInput[]): bigint {
  return values.reduce<bigint>((total, v) => total + toCents(v), ZERO);
}

/** The pieces of a formatted amount, so the cents can be drawn smaller. */
export function moneyParts(value: MoneyInput) {
  const cents = toCents(value);
  const negative = cents < ZERO;
  const abs = negative ? -cents : cents;
  const whole = (abs / HUNDRED).toString().replace(/\B(?=(\d{3})+$)/g, MONEY_FORMAT.thousands);
  const fraction = (abs % HUNDRED).toString().padStart(2, "0");
  return { negative, whole, fraction };
}

/** "1 234,56", "−1 234,56", or "–" when there is no amount. */
export function formatMoney(value: MoneyInput | null | undefined): string {
  if (value === null || value === undefined) return MONEY_FORMAT.empty;
  const { negative, whole, fraction } = moneyParts(value);
  return `${negative ? MONEY_FORMAT.minus : ""}${whole}${MONEY_FORMAT.decimal}${fraction}`;
}

/**
 * What a person typed in a money field.
 * - "ok": one clear reading.
 * - "ambiguous": "1.234" could be a typo for 1,23 or mean 1 234,00. We never guess: the field asks.
 * - "invalid": not an amount.
 */
export type ParsedMoneyInput =
  | { kind: "ok"; cents: bigint }
  | { kind: "ambiguous"; cents: bigint }
  | { kind: "invalid" };

const DIGITS = /^\d+$/;
// Thousands groups: "1.234.567" or "1 234 567". The first group has no leading zero.
const DOT_GROUPS = /^[1-9]\d{0,2}(?:\.\d{3})+$/;
const SPACE_GROUPS = /^[1-9]\d{0,2}(?: \d{3})+$/;

/** Reads "1 234,56", "1.234,56", "1234,5", "12.50" or "1234". A comma is always the decimal sign. */
export function parseMoneyInput(text: string, { allowNegative = false } = {}): ParsedMoneyInput {
  let s = text.replace(/[  ]/g, " ").replace(/€/g, "").trim();
  let negative = false;
  if (/^[-−]/.test(s)) {
    if (!allowNegative) return { kind: "invalid" };
    negative = true;
    s = s.slice(1).trim();
  }
  if (s === "") return { kind: "invalid" };

  const build = (whole: string, fraction: string, kind: "ok" | "ambiguous"): ParsedMoneyInput => {
    const cents = BigInt(whole.replace(/[ .]/g, "")) * HUNDRED + BigInt(fraction.padEnd(2, "0"));
    return { kind, cents: negative ? -cents : cents };
  };
  const wholeOk = (w: string) => DIGITS.test(w) || DOT_GROUPS.test(w) || SPACE_GROUPS.test(w);

  const comma = s.split(",");
  if (comma.length > 2) return { kind: "invalid" };
  if (comma.length === 2) {
    const [whole, fraction] = comma;
    if (!wholeOk(whole) || !/^\d{1,2}$/.test(fraction)) return { kind: "invalid" };
    return build(whole, fraction, "ok");
  }

  if (DIGITS.test(s) || SPACE_GROUPS.test(s)) return build(s, "", "ok");
  // One dot and exactly three digits after it: the case that used to book 1,23 €.
  if (/^[1-9]\d{0,2}\.\d{3}$/.test(s)) return build(s, "", "ambiguous");
  if (DOT_GROUPS.test(s)) return build(s, "", "ok");
  // A dot with one or two digits can only be a decimal sign ("12.5" from an English keyboard).
  const dotDecimal = /^(\d+)\.(\d{1,2})$/.exec(s);
  if (dotDecimal) return build(dotDecimal[1], dotDecimal[2], "ok");
  return { kind: "invalid" };
}
