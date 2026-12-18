// What the admin pages take from the URL, and the error codes of the retry. Everything from outside is
// checked here: a value that isn't allowed reads as "not set".

export const JOB_STATUSES = ["queued", "running", "done", "failed"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const JOB_TYPES = ["read_document", "import_bank", "import_excel", "export_pdf", "export_backup"] as const;
export type JobType = (typeof JOB_TYPES)[number];

type Param = string | string[] | undefined;
const MAX_PAGE = 10_000;
const SEARCH_MAX = 100;

const oneOf = <T extends string>(values: readonly T[], value: Param) => values.find((v) => v === value) ?? null;

export const parseStatus = (value: Param) => oneOf(JOB_STATUSES, value);
export const parseType = (value: Param) => oneOf(JOB_TYPES, value);

export function parsePage(value: Param): number {
  const page = typeof value === "string" && /^\d{1,5}$/.test(value) ? Number(value) : 1;
  return Math.min(Math.max(page, 1), MAX_PAGE);
}

export const parseSearch = (value: Param) => (typeof value === "string" ? value.trim().slice(0, SEARCH_MAX) : "");

/** Today in Kosovo, as 2026-12-15. */
export const kosovoToday = (now = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Belgrade", dateStyle: "short" }).format(now);

/** A month such as "2026-12", from 2020 to the current one. Anything else is the current month. */
export function parseMonth(value: Param, today = kosovoToday()): string {
  const current = today.slice(0, 7);
  return typeof value === "string" && /^20[2-9]\d-(0[1-9]|1[0-2])$/.test(value) && value <= current ? value : current;
}

/** The month `by` months away: ("2026-12", 1) is "2027-01". */
export function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}

/** The first and the last day of a month, for admin_ai_usage. */
export function monthRange(month: string): { from: string; to: string } {
  const [year, number] = month.split("-").map(Number);
  return { from: `${month}-01`, to: new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10) };
}

/** AI reads per company per day: the same variable and default as the worker (services/ai/kontix_ai/config.py). */
export function aiDailyLimit(raw = process.env.AI_DAILY_LIMIT): number {
  const value = raw?.trim() ?? "";
  return /^\d{1,9}$/.test(value) && Number(value) > 0 ? Number(value) : 50;
}

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
export const parseJobId = (input: unknown) => (typeof input === "string" && UUID.test(input) ? input : null);

export type RetryErrorCode = "signedOut" | "invalid" | "notAllowed" | "notFailed" | "failed";

/** KX006: not the platform admin, or no such job. KX010: the job isn't failed (any more). */
export function fromRetryError(error: { message?: string } | null | undefined): RetryErrorCode {
  const code = /\bKX\d{3}\b/.exec(error?.message ?? "")?.[0];
  return code === "KX006" ? "notAllowed" : code === "KX010" ? "notFailed" : "failed";
}
