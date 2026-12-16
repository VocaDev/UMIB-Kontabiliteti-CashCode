// The time calculator. Every number is the visitor's own; nothing here is a measured result.
export type SavingsInput = { bills: number; handMinutes: number; checkMinutes: number; hourCents: number };

/** An example number of bills a month: one business, ten of them for a freelance accountant, one company. */
export const PRESETS = { business: 60, freelance: 600, company: 250 } as const;

export const START: SavingsInput = { bills: PRESETS.freelance, handMinutes: 4, checkMinutes: 1, hourCents: 600 };

/** The minutes given back in a year of such months, and what they are worth in whole cents. Never below zero. */
export function yearlySavings({ bills, handMinutes, checkMinutes, hourCents }: SavingsInput) {
  const minutes = Math.max(0, 12 * bills * (handMinutes - checkMinutes));
  return { minutes, cents: BigInt(Math.round((minutes * hourCents) / 60)) };
}

/** Hours with at most one decimal and a decimal comma, as the app writes numbers. */
export function formatHours(minutes: number) {
  return String(Math.round(minutes / 6) / 10).replace(".", ",").replace(/^(\d)(\d{3})/, "$1\u00a0$2");
}
