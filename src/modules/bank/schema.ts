// The "add a bank account" form (#155): a bank name, an optional IBAN and the ledger account it books to.
// The database checks the rest (the account is the company's, one bank per ledger account, the role).

export type BankAccountFields = { bankName: string; iban: string | null; accountId: string };
export type BankAccountInputError = "bankName" | "iban" | "account";

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const MAX_NAME = 100;

/** An IBAN as ISO 13616 checks it: country, two check digits, then letters and digits, mod 97 = 1. */
export function normalizeIban(raw: string): string | null {
  const iban = raw.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z\d]{11,30}$/.test(iban)) return null;
  const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (letter) => String(letter.charCodeAt(0) - 55));
  let rest = 0;
  for (const digit of digits) rest = (rest * 10 + Number(digit)) % 97;
  return rest === 1 ? iban : null;
}

export function parseBankAccount(form: FormData): { ok: true; data: BankAccountFields } | { ok: false; code: BankAccountInputError } {
  const name = form.get("bankName");
  const bankName = typeof name === "string" ? name.trim() : "";
  if (!bankName || bankName.length > MAX_NAME || bankName.includes("\0")) return { ok: false, code: "bankName" };

  const rawIban = form.get("iban");
  if (rawIban !== null && typeof rawIban !== "string") return { ok: false, code: "iban" };
  let iban: string | null = null;
  if (rawIban?.trim()) {
    iban = normalizeIban(rawIban);
    if (!iban) return { ok: false, code: "iban" };
  }

  const accountId = form.get("accountId");
  if (typeof accountId !== "string" || !UUID.test(accountId)) return { ok: false, code: "account" };
  return { ok: true, data: { bankName, iban, accountId } };
}
