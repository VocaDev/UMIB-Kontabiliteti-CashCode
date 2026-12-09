// Checks the input of the payroll actions (#215) before the database, which checks again.
import { fromCents, parseMoneyInput } from "../../lib/money";

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export type EmployeeInput = { name: string; gross: string; startDate: string; endDate: string | null };
export type NewEmployee = EmployeeInput & { companyId: string };
export type EmployeeChange = EmployeeInput & { id: string };
type Parsed<T> = { ok: true; data: T } | { ok: false; code: "invalid" };

const isDate = (value: unknown): value is string =>
  typeof value === "string" && DATE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

/** The fields of one employee. The gross is what the person typed: "800", "800,00" or "1 200,50"; never ambiguous. */
function parseFields(input: Record<string, unknown>): EmployeeInput | null {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const gross = typeof input.gross === "string" ? parseMoneyInput(input.gross) : { kind: "invalid" as const };
  const endDate = input.endDate === null || input.endDate === undefined || input.endDate === "" ? null : input.endDate;
  if (!name || name.length > 200 || gross.kind !== "ok" || gross.cents <= BigInt(0) || !isDate(input.startDate)
      || (endDate !== null && (!isDate(endDate) || endDate < input.startDate))) {
    return null;
  }
  return { name, gross: fromCents(gross.cents), startDate: input.startDate, endDate };
}

export function parseNewEmployee(input: unknown): Parsed<NewEmployee> {
  const record = (input ?? {}) as Record<string, unknown>;
  const fields = parseFields(record);
  if (!fields || typeof record.companyId !== "string" || !UUID.test(record.companyId)) return { ok: false, code: "invalid" };
  return { ok: true, data: { ...fields, companyId: record.companyId } };
}

export function parseEmployeeChange(input: unknown): Parsed<EmployeeChange> {
  const record = (input ?? {}) as Record<string, unknown>;
  const fields = parseFields(record);
  if (!fields || typeof record.id !== "string" || !UUID.test(record.id)) return { ok: false, code: "invalid" };
  return { ok: true, data: { ...fields, id: record.id } };
}

export const parsePeriodId = (input: unknown) => (typeof input === "string" && UUID.test(input) ? input : null);
