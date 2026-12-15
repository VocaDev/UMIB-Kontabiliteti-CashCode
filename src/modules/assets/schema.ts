// Checks the input of the Pajisjet actions (#216) before the database, which checks again.
import { fromCents, parseMoneyInput } from "../../lib/money";

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const YEARS = /^\d{1,2}$/;

export type AssetInput = {
  name: string; purchaseDate: string; cost: string; years: number;
  assetAccountId: string; accumulatedAccountId: string; expenseAccountId: string;
};
export type NewAsset = AssetInput & { companyId: string };
export type AssetChange = AssetInput & { id: string };
type Parsed<T> = { ok: true; data: T } | { ok: false; code: "invalid" };

const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const isDate = (value: unknown): value is string =>
  typeof value === "string" && DATE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

/** The fields of one asset. The cost is what the person typed, without VAT: "1200", "1 200,00"; never ambiguous. */
function parseFields(input: Record<string, unknown>): AssetInput | null {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const cost = typeof input.cost === "string" ? parseMoneyInput(input.cost) : { kind: "invalid" as const };
  const years = typeof input.years === "string" && YEARS.test(input.years.trim()) ? Number(input.years.trim()) : Number.NaN;
  const { assetAccountId, accumulatedAccountId, expenseAccountId } = input;
  if (!name || name.length > 200 || cost.kind !== "ok" || cost.cents <= BigInt(0) || !isDate(input.purchaseDate)
      || !(years >= 1 && years <= 50) || !isUuid(assetAccountId) || !isUuid(accumulatedAccountId)
      || !isUuid(expenseAccountId) || assetAccountId === accumulatedAccountId) {
    return null;
  }
  return {
    name, purchaseDate: input.purchaseDate, cost: fromCents(cost.cents), years,
    assetAccountId, accumulatedAccountId, expenseAccountId,
  };
}

export function parseNewAsset(input: unknown): Parsed<NewAsset> {
  const record = (input ?? {}) as Record<string, unknown>;
  const fields = parseFields(record);
  if (!fields || !isUuid(record.companyId)) return { ok: false, code: "invalid" };
  return { ok: true, data: { ...fields, companyId: record.companyId } };
}

export function parseAssetChange(input: unknown): Parsed<AssetChange> {
  const record = (input ?? {}) as Record<string, unknown>;
  const fields = parseFields(record);
  if (!fields || !isUuid(record.id)) return { ok: false, code: "invalid" };
  return { ok: true, data: { ...fields, id: record.id } };
}

export const parsePeriodId = (input: unknown) => (isUuid(input) ? input : null);
