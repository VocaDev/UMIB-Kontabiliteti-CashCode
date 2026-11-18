import { describe, expect, it, vi } from "vitest";
import { DB_ERRORS, errorCodeOf } from "./errors";
import { postManualEntry, verifyBooks, type Rpc } from "./post";
import type { EntryInput } from "./schema";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";

const INPUT: EntryInput = {
  companyId: "11111111-1111-4111-8111-111111111111",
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

describe("postManualEntry", () => {
  it("calls post_entry as a manual entry with the form's id as the source id", async () => {
    const { rpc, client } = fake({ data: "entry-id" });
    expect(await postManualEntry(client, INPUT)).toEqual({ ok: true, entryId: "entry-id" });
    expect(rpc).toHaveBeenCalledWith("post_entry", {
      p_company_id: INPUT.companyId,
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

  it.each(DB_ERRORS)("maps %s from the database to its code", async (code) => {
    const { client } = fake({ error: { message: code } });
    expect(await postManualEntry(client, INPUT)).toEqual({ ok: false, code });
  });

  it("maps a retry of the same form to KX010", async () => {
    const { client } = fake({ error: { message: "KX010" } });
    expect(await postManualEntry(client, INPUT)).toEqual({ ok: false, code: "KX010" });
  });

  it("maps anything else to unknown, and never trusts a reply without an id", async () => {
    expect(await postManualEntry(fake({ error: { message: "connection reset" } }).client, INPUT)).toEqual({ ok: false, code: "unknown" });
    expect(await postManualEntry(fake({ data: null }).client, INPUT)).toEqual({ ok: false, code: "unknown" });
  });
});

describe("errorCodeOf", () => {
  it("finds the code inside a longer message and ignores codes that don't exist", () => {
    expect(errorCodeOf({ message: "KX001" })).toBe("KX001");
    expect(errorCodeOf({ message: "error: KX004 (period)" })).toBe("KX004");
    expect(errorCodeOf({ message: "KX014" })).toBe("unknown");
    expect(errorCodeOf(null)).toBe("unknown");
  });

  it("has a message in Albanian and English for every code the form can show", () => {
    for (const messages of [sq, en] as Record<string, string>[]) {
      for (const code of [...DB_ERRORS, "form.company", "form.request", "form.date", "form.description", "auth", "unknown"]) {
        expect(messages[`errors.${code}`], `errors.${code}`).toBeTruthy();
      }
    }
  });
});

describe("verifyBooks", () => {
  it("returns null for an intact chain and the first broken seq otherwise", async () => {
    expect(await verifyBooks(fake({ data: null }).client, INPUT.companyId)).toEqual({ ok: true, brokenAt: null });
    expect(await verifyBooks(fake({ data: 7 }).client, INPUT.companyId)).toEqual({ ok: true, brokenAt: 7 });
    expect(await verifyBooks(fake({ error: { message: "KX006" } }).client, INPUT.companyId)).toEqual({ ok: false, code: "KX006" });
  });
});
