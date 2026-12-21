// How the VAT credit of the months before is shown (#384).
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { translate, type MessageKey, type MessageVars } from "../shell/messages";
import { VatCredit, VatCreditNote } from "./vat-credit";

vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));

const t = (key: MessageKey, vars?: MessageVars) => translate("sq", key, vars);
const vat = (amount: number, result: number, before: number, left: number, waitsFor: string | null = null) =>
  ({ amount: BigInt(amount), result: BigInt(result), creditBefore: BigInt(before), creditLeft: BigInt(left), waitsFor });
const rows = (v: ReturnType<typeof vat>) => [...renderToStaticMarkup(<VatCredit vat={v} t={t} />)
  .matchAll(/<dt[^>]*>(.*?)<\/dt><dd[^>]*>(.*?)<\/dd>/g)].map(([, label, value]) => `${label.replace("&#x27;", "'")}: ${value}`);

it("shows the sum of the issue so it can be followed: 54,00 − 36,00 = 18,00", () => {
  expect(rows(vat(1800, 5400, 3600, 0))).toEqual([
    "TVSH-ja e këtij muaji: 54,00 €", "Kredi nga muaji i kaluar (kutia 68): 36,00 €",
    "Për t'u paguar (kutia 72): 18,00 €", "Kredi që kalon te muaji tjetër (kutia 71): 0,00 €",
  ]);
});

it("calls a month below zero a credit, without a minus sign", () => {
  expect(rows(vat(0, -6400, 3600, 10000))).toEqual([
    "Kredia e këtij muaji: 64,00 €", "Kredi nga muaji i kaluar (kutia 68): 36,00 €",
    "Për t'u paguar (kutia 72): 0,00 €", "Kredi që kalon te muaji tjetër (kutia 71): 100,00 €",
  ]);
});

it("says which month has to be declared first", () => {
  expect(renderToStaticMarkup(<VatCredit vat={vat(5400, 5400, 0, 0, "2026-10")} t={t} />)).toContain("TVSH-ja për tetor 2026 ende nuk është deklaruar.");
});

it("the summaries say it in one sentence, and nothing when there is no credit in play", () => {
  const note = (v: ReturnType<typeof vat>) => renderToStaticMarkup(<VatCreditNote vat={v} t={t} />);
  expect(note(vat(1800, 5400, 3600, 0))).toContain("TVSH-ja e muajit është 54,00 €. Prej saj u zbrit kredia 36,00 € nga muaji i kaluar.");
  expect(note(vat(5400, 5400, 0, 0, "2026-10"))).toContain("tetor 2026");
  expect(note(vat(5400, 5400, 0, 0))).toBe("");
  expect(note(vat(0, 0, 0, 0, "2026-10"))).toBe("");
});
