// Turns the owner's plain answer into balanced journal lines (#116), and checks the VAT of any draft.
// Pure functions: the categories, the posting accounts and the VAT rates come in as data.
// All arithmetic is in integer cents (bigint). Nothing here passes an amount through Number().
import { fromCents, toCents } from "../../lib/money";
import { rentTaxOf } from "./rent-schema";
import type { DraftLineInput, PaidBy } from "./schema";

const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
const FULL = BigInt(10000); // 100 % in hundredths of a percent

/** A VAT code with the rate that is valid on the entry date. `rate` is in hundredths of a percent: 18 % is 1800. */
export type VatInfo = { id: string; kind: string; rate: bigint | null };

export type VatCodeRow = { id: string; kind: string; vat_rate_code: string | null };
export type VatRateRow = { code: string; rate: number | string; valid_from: string; valid_to: string | null };

/** The rates are configuration, not constants (AGENTS.md rule 6): read from vat_rates, valid on the date. */
export function resolveVat(codes: VatCodeRow[], rates: VatRateRow[], date: string): Map<string, VatInfo> {
  const out = new Map<string, VatInfo>();
  for (const c of codes) {
    const valid = rates
      .filter((r) => r.code === c.vat_rate_code && r.valid_from <= date && (r.valid_to === null || r.valid_to >= date))
      .sort((a, b) => (a.valid_from < b.valid_from ? 1 : -1));
    // A rate is numeric(5,2). It is read as text, "18" or "8.5", never as a float.
    out.set(c.id, { id: c.id, kind: c.kind, rate: valid[0] ? toCents(String(valid[0].rate)) : null });
  }
  return out;
}

const roundDiv = (numerator: bigint, denominator: bigint) => (numerator * TWO + denominator) / (denominator * TWO);
const amountOf = (l: DraftLineInput) => toCents(l.debit) + toCents(l.credit);

/**
 * The VAT line is never trusted from the screen. For each VAT code, the tax lines must equal
 * the base lines times the rate, within 0,01 €. Codes without a rate (exempt, reverse charge, import)
 * are left to the accountant, and the database still checks the codes and roles.
 */
export function checkVat(lines: DraftLineInput[], vat: Map<string, VatInfo>): boolean {
  const base = new Map<string, bigint>();
  const tax = new Map<string, bigint>();
  for (const l of lines) {
    if (!l.vatCodeId) continue;
    if (!vat.has(l.vatCodeId)) return false;
    const sums = l.vatRole === "tax" ? tax : base;
    sums.set(l.vatCodeId, (sums.get(l.vatCodeId) ?? ZERO) + amountOf(l));
  }
  for (const id of new Set([...base.keys(), ...tax.keys()])) {
    const info = vat.get(id)!;
    if (info.rate === null || (info.kind !== "input" && info.kind !== "output")) continue;
    const expected = roundDiv((base.get(id) ?? ZERO) * info.rate, FULL);
    const diff = (tax.get(id) ?? ZERO) - expected;
    if ((diff < ZERO ? -diff : diff) > ONE) return false;
  }
  return true;
}

export type PlainEntry = {
  /** The category's direction: "in" is a purchase or expense, "out" is a sale or income. */
  direction: "in" | "out";
  /** What was paid, VAT included. */
  amount: string;
  paidBy: PaidBy;
  /** The expense or revenue account of the category. */
  categoryAccountId: string;
  vatCodeId: string | null;
  partnerId: string | null;
  description: string | null;
  /** Rent (#392): the tax held back from it, for ATK. The landlord gets that much less. `rate` in hundredths of a percent. */
  withhold?: { accountId: string; rate: bigint };
};

/** The company's mapping of purposes to account ids (posting_accounts). */
export type PostingAccounts = Partial<Record<"cash" | "bank" | "payables" | "receivables" | "vat_input" | "vat_output", string>>;

/** KX007: the amount is wrong. KX003: an account is missing. vat: the VAT code does not fit this entry. */
export type BuildResult = { ok: true; lines: DraftLineInput[] } | { ok: false; code: "KX007" | "KX003" | "vat" };

/**
 * Cash, bank or "not paid yet", with or without VAT. The amount is the total on the receipt.
 *   purchase: debit the expense (net), debit input VAT, credit cash / bank / payables (total)
 *   rent:     as a purchase, but the credit is split: the landlord gets the total less the tax, ATK the tax
 *   sale:     debit cash / bank / receivables (total), credit revenue (net), credit output VAT
 * Net is the total divided by (1 + rate), rounded to the cent, and the VAT is the rest, so the lines always balance.
 */
export function buildLines(entry: PlainEntry, accounts: PostingAccounts, vat: Map<string, VatInfo>): BuildResult {
  let total: bigint;
  try {
    total = toCents(entry.amount);
  } catch {
    return { ok: false, code: "KX007" };
  }
  if (total <= ZERO) return { ok: false, code: "KX007" };

  const purchase = entry.direction === "in";
  const settle = accounts[entry.paidBy === "unpaid" ? (purchase ? "payables" : "receivables") : entry.paidBy];
  if (!settle || !entry.categoryAccountId) return { ok: false, code: "KX003" };

  let net = total;
  let tax = ZERO;
  let taxAccount: string | undefined;
  let info: VatInfo | undefined;
  if (entry.vatCodeId) {
    info = vat.get(entry.vatCodeId);
    const fits = info && (info.kind === (purchase ? "input" : "output") || info.kind === "exempt" || info.kind === "out_of_scope");
    if (!info || !fits) return { ok: false, code: "vat" };
    if (info.rate !== null && info.rate > ZERO && (info.kind === "input" || info.kind === "output")) {
      net = roundDiv(total * FULL, FULL + info.rate);
      tax = total - net;
      taxAccount = accounts[purchase ? "vat_input" : "vat_output"];
      if (!taxAccount) return { ok: false, code: "KX003" };
    }
  }

  // The partner goes on every line, as post_invoice does: a purchase paid at once has no payable line,
  // and the VAT books read the supplier from the entry's lines. Partner balances read only the
  // receivable and payable accounts, so the other lines don't change them.
  const line = (accountId: string, cents: bigint, onDebit: boolean, vatRole: "base" | "tax" | null): DraftLineInput => ({
    accountId,
    partnerId: entry.partnerId,
    debit: fromCents(onDebit ? cents : ZERO),
    credit: fromCents(onDebit ? ZERO : cents),
    description: entry.description,
    vatCodeId: vatRole ? entry.vatCodeId : null,
    vatRole,
  });

  const held = purchase && entry.withhold ? rentTaxOf(net, entry.withhold.rate) : ZERO;

  const lines = [
    line(entry.categoryAccountId, net, purchase, entry.vatCodeId ? "base" : null),
    ...(tax > ZERO ? [line(taxAccount!, tax, purchase, "tax")] : []),
    line(settle, total - held, !purchase, null),
    ...(held > ZERO ? [line(entry.withhold!.accountId, held, false, null)] : []),
  ];
  return { ok: true, lines };
}
