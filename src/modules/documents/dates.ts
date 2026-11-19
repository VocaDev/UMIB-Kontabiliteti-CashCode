/** Today in Kosovo, as an ISO date. */
export function kosovoToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Belgrade" }).format(now);
}
