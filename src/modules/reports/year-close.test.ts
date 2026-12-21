// Viti's list (#238), from the blockers of year_close_check (#229).
import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import { getYearClose, yearItems } from "./year-close";

const states = (blockers: Parameters<typeof yearItems>[0]) =>
  Object.fromEntries(yearItems(blockers).map(({ kind, state, month, year }) => [kind, [state, month ?? year].filter(Boolean).join(" ")]));
const done = { ended: "done", months: "done", december: "done", vat: "done", depreciation: "done", payroll: "done" };

it("is all done when nothing blocks", () => {
  expect(states([])).toEqual(done);
});

it("names the first month of each gap, and looks at December after the months before it", () => {
  expect(states([{ kind: "year_not_ended" }, { kind: "month_open", month: 11 }, { kind: "month_open", month: 3 },
    { kind: "vat", month: 5 }, { kind: "vat", month: 4 }, { kind: "payroll", month: 12 }])).toEqual({
    ended: "missing", months: "missing 3", december: "waiting", vat: "missing 4", depreciation: "done", payroll: "missing 12" });
  expect(states([{ kind: "december_not_ready", month: 12 }])).toEqual({ ...done, december: "missing 12" });
});

it("tells a December sealed on its own from one that isn't ready", () => {
  expect(states([{ kind: "december_sealed", month: 12 }])).toEqual({ ended: "done", months: "done", decemberSealed: "missing 12",
    vat: "done", depreciation: "done", payroll: "done" });
});

it("shows an earlier year, a missing account and anything new only when they block", () => {
  expect(states([{ kind: "earlier_year", year: 2025 }, { kind: "earlier_year", year: 2024 }, { kind: "no_retained_earnings" }]))
    .toEqual({ ...done, earlierYear: "missing 2024", account: "missing" });
  expect(states([{ kind: "something_new" }])).toEqual({ ...done, other: "missing" });
});

it("reads the check, the closed year and what the closing entry will move", async () => {
  const answers: Record<string, unknown> = {
    year_close_check: { ready: false, blockers: [{ kind: "december_not_ready", month: 12 }], warnings: [{ kind: "payroll", month: 5 }, { kind: "payroll", month: 2 }] },
    fiscal_years: [],
    year_income_statement: [{ kind: "revenue", code: "7010", name_sq: "Shitja", name_en: null, amount: "1000.00", prior_amount: "0.00" },
      { kind: "result", code: null, name_sq: null, name_en: null, amount: "1000.00", prior_amount: "0.00" }],
  };
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch: async (input) =>
    Response.json(answers[new URL(String(input)).pathname.split("/").at(-1)!]) } });
  const context = { db, company: { id: "company-a" } } as never;
  expect(await getYearClose(context, 2025)).toMatchObject({ year: 2025, closed: null, ready: false, result: BigInt(100000), hasActivity: true,
    warnings: [{ kind: "payroll", months: [2, 5] }] });
  answers.year_close_check = { ready: true };
  await expect(getYearClose(context, 2025)).rejects.toThrow();
});
