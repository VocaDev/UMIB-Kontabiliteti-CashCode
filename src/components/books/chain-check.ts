// The figures of a chain check, for the accountant's and the CEO's verification screens (#327).
export type ChainResult = { status: "valid" | "empty" | "error" } | { status: "broken"; seq: string };

/** How many entries the check looked at: it stops at the first mismatch. */
export function checkedCount(chain: { seq: string }[], result: ChainResult): number {
  if (result.status === "broken") return chain.filter(({ seq }) => BigInt(seq) <= BigInt(result.seq)).length;
  return result.status === "valid" ? chain.length : 0;
}

/** When the check ran: `at` tells two runs apart, `label` is the time on the screen, with its seconds. */
export const runTime = (lang: string, now = new Date()) => ({
  at: now.getTime(),
  label: new Intl.DateTimeFormat(lang, { timeZone: "Europe/Belgrade", dateStyle: "medium", timeStyle: "medium", hourCycle: "h23" }).format(now),
});
