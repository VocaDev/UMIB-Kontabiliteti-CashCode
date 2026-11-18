import { describe, expect, it, vi } from "vitest";
import { DB_ERROR_CODES } from "./errors";
import type { EntryInput } from "./manual-entry";
import { postManualEntry, verifyBooks, type Rpc } from "./post";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";

const COMPANY = "11111111-1111-4111-8111-111111111111";

const INPUT: EntryInput = {
  companyId: COMPANY,
  sourceId: "22222222-2222-4222-8222-222222222222",
  entryDate: "2026-11-18",
  description: "Sale for cash",
  lines: [
    { accountId: "a", debit: "10.00", credit: "0.00" },
    { accountId: "b", debit: "0.00", credit: "10.00" },
  ],
};

const fake = (result: { data?: unknown; error?: { message?: string } | null }) => {
  const rpc = vi.fn(async () => ({ data: result.data ?? null, error: result.error ?? null }));
  return { rpc, client: { rpc } satisfies Rpc };
};

describe("verifyBooks", () => {
  it("returns null for an intact chain and the first broken seq otherwise", async () => {
    const intact = fake({ data: null });
    expect(await verifyBooks(intact.client, COMPANY)).toEqual({ ok: true, brokenAt: null });
    expect(intact.rpc).toHaveBeenCalledWith("verify_chain", { p_company_id: COMPANY });
    expect(await verifyBooks(fake({ data: 7 }).client, COMPANY)).toEqual({ ok: true, brokenAt: 7 });
  });

  it("maps a database error to its code, and anything else to failed", async () => {
    expect(await verifyBooks(fake({ error: { message: "KX006" } }).client, COMPANY)).toEqual({ ok: false, code: "KX006" });
    expect(await verifyBooks(fake({ error: { message: "connection reset" } }).client, COMPANY)).toEqual({ ok: false, code: "failed" });
  });
});

describe("postManualEntry", () => {
  it("calls post_entry as a manual entry with the form's id as the source id", async () => {
    const { rpc, client } = fake({ data: "entry-id" });
    expect(await postManualEntry(client, INPUT)).toEqual({ ok: true, entryId: "entry-id" });
    expect(rpc).toHaveBeenCalledWith("post_entry", {
      p_company_id: COMPANY,
      p_entry_date: "2026-11-18",
      p_description: "Sale for cash",
      p_lines: [
        { account_id: "a", debit: "10.00", credit: "0.00" },
        { account_id: "b", debit: "0.00", credit: "10.00" },
      ],
      p_source: "manual",
      p_source_id: INPUT.sourceId,
    });
  });

  it.each(DB_ERROR_CODES)("maps %s from the database to its code", async (code) => {
    expect(await postManualEntry(fake({ error: { message: code } }).client, INPUT)).toEqual({ ok: false, code });
  });

  it("maps a retry of the same form to KX010", async () => {
    expect(await postManualEntry(fake({ error: { message: "KX010" } }).client, INPUT)).toEqual({ ok: false, code: "KX010" });
  });

  it("maps any other failure to failed, and never trusts a reply without an id", async () => {
    expect(await postManualEntry(fake({ error: { message: "connection reset" } }).client, INPUT)).toEqual({ ok: false, code: "failed" });
    expect(await postManualEntry(fake({ data: null }).client, INPUT)).toEqual({ ok: false, code: "failed" });
  });

  it("has a message in Albanian and English for every code the form can show", () => {
    for (const messages of [sq, en] as Record<string, string>[]) {
      for (const code of [...DB_ERROR_CODES, "signedOut", "invalid", "failed"]) {
        expect(messages[`ledger.error.${code}`], code).toBeTruthy();
      }
    }
  });
});
