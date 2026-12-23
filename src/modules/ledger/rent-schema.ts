// The tax held back from rent (#392): 9% of the rent without VAT, for ATK, form WR. The rate comes from tax_rates.
// Pure, so the form can show the same split that the server posts.
import { toCents } from "../../lib/money";
import type { Parsed } from "./schema";

/** The accounts of the chart: the rent, and what is held back from it. */
export const RENT_ACCOUNT = "6020";
export const RENT_TAX_ACCOUNT = "4220";

export const RENT_DECISIONS = ["withheld", "exempt"] as const;
/** "withheld": the tax goes to ATK. "exempt": the landlord's income is exempt, so nothing is held back. */
export type RentDecision = (typeof RENT_DECISIONS)[number];

const FULL = BigInt(10000); // 100 % in hundredths of a percent
const TWO = BigInt(2);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type TaxRateRow = { rate: number | string; valid_from: string; valid_to: string | null };

/** The rate valid on a date, in hundredths of a percent (9 % is 900), or null. */
export function rentRateOn(rates: TaxRateRow[], date: string): bigint | null {
  const valid = rates.filter((r) => r.valid_from <= date && (r.valid_to === null || r.valid_to >= date))
    .sort((a, b) => (a.valid_from < b.valid_from ? 1 : -1))[0];
  // numeric(6,3) as text, "9.000": a third decimal that isn't zero doesn't fit in hundredths and is refused by toCents.
  return valid ? toCents(String(valid.rate).replace(/(\.\d\d)0+$/, "$1")) : null;
}

/** The tax on a rent without VAT, rounded to the cent, half up, as post_rent_tax computes it. */
export const rentTaxOf = (netCents: bigint, rate: bigint) => (netCents * rate * TWO + FULL) / (FULL * TWO);

export const isRentDecision = (value: unknown): value is RentDecision => (RENT_DECISIONS as readonly unknown[]).includes(value);

export function parseRentAnswer(input: unknown): Parsed<{ entryId: string; decision: RentDecision }> {
  const raw = typeof input === "object" && input !== null ? input as Record<string, unknown> : {};
  return typeof raw.entryId === "string" && UUID.test(raw.entryId) && isRentDecision(raw.decision)
    ? { ok: true, data: { entryId: raw.entryId.toLowerCase(), decision: raw.decision } } : { ok: false, code: "invalid" };
}
