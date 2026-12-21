import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { getPostingAccounts, type PostingPurpose } from "../ledger/queries";
import { resolveCompany } from "../tenancy/queries";
import { getBankLedgerChoices } from "./accounts";
import { addBankAccount } from "./actions";
import { normalizeIban, parseBankAccount } from "./schema";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../tenancy/queries", () => ({ resolveCompany: vi.fn() }));
vi.mock("../ledger/queries", () => ({ getPostingAccounts: vi.fn() }));

const COMPANY = { id: "company-a", name: "Company A", nui: null, color: null, vat_registered: true };
const A2610 = "aa000000-0000-0000-0000-000000002610";
const A2620 = "aa000000-0000-0000-0000-000000002620";
const A2650 = "aa000000-0000-0000-0000-000000002650";
const A2660 = "aa000000-0000-0000-0000-000000002660";
const A1200 = "aa000000-0000-0000-0000-000000001200";
const A2410 = "aa000000-0000-0000-0000-000000002410";

function form(values: Record<string, string> = {}) {
  const input = new FormData();
  for (const [key, value] of Object.entries({ bankName: " ProCredit ", iban: "xk05 1212 0123 4567 8906", accountId: A2610, ...values })) {
    input.set(key, value);
  }
  return input;
}

const request = vi.fn<(request: Request) => Promise<Response>>();

function signIn(role: "admin" | "accountant" | "owner" = "admin") {
  const db = createClient("https://kontix.test", "test-key", {
    global: { fetch: (url, init) => request(new Request(url, init)) },
  });
  const context = { status: "ready" as const, db, company: COMPANY, role, memberships: [] };
  vi.mocked(resolveCompany).mockResolvedValue(context);
  return context;
}

/** The asset account is found, then the insert answers with `insert`. */
function database(insert: Response = Response.json({ id: "bank-1" }, { status: 201 }), account: unknown[] = [{ id: A2610 }]) {
  request.mockImplementation(async (req) => new URL(req.url).pathname.endsWith("/accounts") ? Response.json(account) : insert.clone());
}

beforeEach(() => {
  vi.resetAllMocks();
  signIn();
  database();
});

describe("normalizeIban", () => {
  it.each([
    ["XK05 1212 0123 4567 8906", "XK051212012345678906"],
    ["xk051212012345678906", "XK051212012345678906"],
    ["AL47 2121 1009 0000 0002 3569 8741", "AL47212110090000000235698741"],
    ["GB82 WEST 1234 5698 7654 32", "GB82WEST12345698765432"],
  ])("accepts %s", (raw, iban) => expect(normalizeIban(raw)).toBe(iban));

  it.each(["XK06 1212 0123 4567 8906", "XK05 1212 0123 4567 8907", "1205 1212 0123 4567 8906", "XK05", "XK05-1212-0123-4567-8906", ""])(
    "refuses %s (a wrong check digit, a typo, no country, too short, other characters)",
    (raw) => expect(normalizeIban(raw)).toBeNull(),
  );
});

describe("parseBankAccount", () => {
  it("trims the name, writes the IBAN without spaces and keeps the ledger account", () => {
    expect(parseBankAccount(form())).toEqual({ ok: true, data: { bankName: "ProCredit", iban: "XK051212012345678906", accountId: A2610 } });
  });

  it("takes a blank IBAN as none", () => {
    expect(parseBankAccount(form({ iban: "  " }))).toEqual({ ok: true, data: { bankName: "ProCredit", iban: null, accountId: A2610 } });
  });

  it.each([
    [{ bankName: "  " }, "bankName"],
    [{ bankName: "x".repeat(101) }, "bankName"],
    [{ bankName: "Pro\0Credit" }, "bankName"],
    [{ iban: "XK06 1212 0123 4567 8906" }, "iban"],
    [{ accountId: "2610" }, "account"],
    [{ accountId: "" }, "account"],
  ])("refuses %o with %s", (values, code) => expect(parseBankAccount(form(values))).toEqual({ ok: false, code }));
});

describe("addBankAccount", () => {
  it("adds the bank account for the resolved company, as the user", async () => {
    expect(await addBankAccount(COMPANY.id, form())).toEqual({ ok: true });
    const [read, write] = request.mock.calls.map(([req]) => req);
    const filters = new URL(read.url).searchParams;
    expect([filters.get("company_id"), filters.get("id"), filters.get("type"), filters.get("is_active"), filters.get("is_postable")])
      .toEqual([`eq.${COMPANY.id}`, `eq.${A2610}`, "eq.asset", "eq.true", "eq.true"]);
    expect(write.method).toBe("POST");
    expect(new URL(write.url).pathname).toMatch(/\/bank_accounts$/);
    expect(await write.json()).toEqual({ company_id: COMPANY.id, account_id: A2610, bank_name: "ProCredit", iban: "XK051212012345678906" });
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([["/business-bank"], ["/business-bank/import"], ["/bank"], ["/bank/import"]]);
  });

  it("lets the accountant add one too", async () => {
    signIn("accountant");
    expect(await addBankAccount(COMPANY.id, form())).toEqual({ ok: true });
  });

  it.each([
    ["the owner (CEO)", () => signIn("owner"), COMPANY.id],
    ["another company than the one open", () => signIn("admin"), "company-b"],
  ])("refuses %s without writing", async (_name, setup, companyId) => {
    setup();
    expect(await addBankAccount(companyId, form())).toEqual({ ok: false, code: "unauthorized" });
    expect(request).not.toHaveBeenCalled();
  });

  it("asks a signed-out user to sign in", async () => {
    vi.mocked(resolveCompany).mockResolvedValue({ status: "signedOut" });
    expect(await addBankAccount(COMPANY.id, form())).toEqual({ ok: false, code: "signedOut" });
  });

  it("checks the form before touching the database", async () => {
    expect(await addBankAccount(COMPANY.id, form({ iban: "XK00 0000" }))).toEqual({ ok: false, code: "iban" });
    expect(request).not.toHaveBeenCalled();
  });

  it("refuses a ledger account that is not an active asset account of the company", async () => {
    database(undefined, []);
    expect(await addBankAccount(COMPANY.id, form())).toEqual({ ok: false, code: "account" });
    expect(request.mock.calls.map(([req]) => req.method)).toEqual(["GET"]);
  });

  it.each([
    ["23505", 409, "accountTaken"],
    ["42501", 403, "unauthorized"],
    ["23503", 409, "account"],
    ["XX000", 500, "failed"],
  ])("turns database error %s into %s", async (code, status, result) => {
    database(Response.json({ code, message: "no" }, { status }));
    expect(await addBankAccount(COMPANY.id, form())).toEqual({ ok: false, code: result });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("turns an unexpected error into failed", async () => {
    vi.mocked(resolveCompany).mockRejectedValue(new Error("down"));
    expect(await addBankAccount(COMPANY.id, form())).toEqual({ ok: false, code: "failed" });
  });
});

describe("getBankLedgerChoices", () => {
  function chart(used: string[], bank: string | undefined = A2610) {
    request.mockImplementation(async (req) => new URL(req.url).pathname.endsWith("/bank_accounts")
      ? Response.json(used.map((account_id) => ({ account_id })))
      : Response.json([
        { id: A2610, code: "2610", name_sq: "Banka, ProCredit", name_en: "Bank - ProCredit" },
        { id: A2620, code: "2620", name_sq: "Banka, TEB", name_en: null },
        { id: A2650, code: "2650", name_sq: "Arka", name_en: "Cash on hand" },
        { id: A2660, code: "2660", name_sq: "Pagesat me kartelë në pritje", name_en: null },
        { id: A1200, code: "1200", name_sq: "Pajisjet", name_en: "Equipment" },
        { id: A2410, code: "2410", name_sq: "Klientët vendorë", name_en: null },
      ].sort((a, b) => a.code.localeCompare(b.code))));
    vi.mocked(getPostingAccounts).mockResolvedValue(new Map([...(bank ? [["bank", bank]] : []), ["cash", A2650]] as [PostingPurpose, string][]));
  }

  it("lists the free bank accounts of the ledger (the bank account's group, not Arka) and preselects the bank posting account (B16)", async () => {
    const context = signIn();
    chart([]);
    const result = await getBankLedgerChoices(context, "en");
    expect(result).toEqual({
      choices: [
        { id: A2610, code: "2610", name: "Bank - ProCredit" },
        { id: A2620, code: "2620", name: "Banka, TEB" },
        { id: A2660, code: "2660", name: "Pagesat me kartelë në pritje" },
      ],
      preselected: A2610,
    });
    const read = request.mock.calls.map(([req]) => new URL(req.url)).find((url) => url.pathname.endsWith("/accounts"))!;
    expect([read.searchParams.get("company_id"), read.searchParams.get("type"), read.searchParams.get("is_active"), read.searchParams.get("is_postable")])
      .toEqual([`eq.${COMPANY.id}`, "eq.asset", "eq.true", "eq.true"]);
  });

  it("leaves out the accounts a bank already uses, and preselects nothing when 2610 is taken", async () => {
    const context = signIn();
    chart([A2610]);
    const result = await getBankLedgerChoices(context);
    expect(result.choices.map((choice) => choice.code)).toEqual(["2620", "2660"]);
    expect(result.choices[0].name).toBe("Banka, TEB");
    expect(result.preselected).toBeNull();
  });

  it("offers every free asset account when the company has no bank posting account", async () => {
    const context = signIn();
    chart([], "");
    expect((await getBankLedgerChoices(context)).choices.map((choice) => choice.code)).toEqual(["1200", "2410", "2610", "2620", "2650", "2660"]);
  });
});
