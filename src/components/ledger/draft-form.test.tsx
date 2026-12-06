import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { I18nProvider } from "../shell/i18n";
import { DraftForm } from "./draft-form";
import type { FormData } from "./plain-draft";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
// The form gets its actions as props; the ledger module's server code isn't needed to draw it.
vi.mock("../../modules/ledger", () => ({ errorMessageKey: (code: string) => `ledger.error.${code}` }));
// Vitest runs without a config file, so it doesn't know the "@/" alias that messages.ts uses for the texts.
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));

const data = (vatRegistered: boolean): FormData => ({
  companyId: "11111111-1111-4111-8111-111111111111",
  categories: [{ id: "rent", direction: "in", labelSq: "Qiraja", labelEn: "Rent", defaultVatCodeId: "v-in_18" }],
  vatCodes: ["in_18", "in_8", "in_vat_free"].map((code) => ({ id: `v-${code}`, code })),
  partners: [],
  posting: { today: "2026-11-25", openMonths: ["2026-11"], sealedMonths: [] },
  vatRegistered,
});
const render = (vatRegistered: boolean, billsOn = false) =>
  renderToStaticMarkup(
    <I18nProvider initialLang="sq">
      <DraftForm layout="plain" mode="expense" data={data(vatRegistered)} backHref="/expenses"
        savePlainDraft={vi.fn()} postDraft={vi.fn()} saveUnpaidBill={billsOn ? vi.fn() : undefined} />
    </I18nProvider>,
  );

it("offers cash or bank, but not \"not paid yet\" until payments are live (#155)", () => {
  const html = render(true);
  expect(html).toContain("Para në dorë");
  expect(html).toContain("Nga banka");
  expect(html).not.toContain("Ende s");
});

it("offers \"not paid yet\" once the payment functions are on the database (#157, part C)", () => {
  expect(render(true, true)).toContain("Ende s&#x27;e kam paguar");
});

it("asks about VAT only when the company is VAT-registered", () => {
  expect(render(true)).toContain("A ka TVSH?");
  expect(render(false)).not.toContain("A ka TVSH?");
});

it("\"Jo\" is the real in_vat_free code, and nothing is chosen before the category", () => {
  const html = render(true);
  expect(html).toContain('value="v-in_vat_free"');
  expect(html).not.toContain('value="none"');
  expect(html).not.toMatch(/type="radio"[^>]*value="v-in_[^"]*"[^>]*checked/);
});

it("income mode asks where the money came from and how it was paid, with no supplier (#157, part B)", () => {
  const income: FormData = {
    ...data(true),
    categories: [{ id: "sales", direction: "out", labelSq: "Shitje produktesh", labelEn: "Product sales", defaultVatCodeId: "v-out_18" }],
    vatCodes: ["out_18", "out_8", "out_exempt"].map((code) => ({ id: `v-${code}`, code })),
  };
  const html = renderToStaticMarkup(
    <I18nProvider initialLang="sq">
      <DraftForm layout="plain" mode="income" data={income} backHref="/sales" savePlainDraft={vi.fn()} postDraft={vi.fn()} />
    </I18nProvider>,
  );
  expect(html).toContain("Prej nga erdhën?");
  expect(html).toContain("Shitje produktesh");
  expect(html).toContain("Sa para hynë?");
  expect(html).toContain("Si u paguat?");
  expect(html).toContain("Në bankë");
  expect(html).not.toContain("Furnitori");
  expect(html).not.toContain("Si e paguat?");
});

it("billErrorKey gives a bill its own words for KX004, KX007, KX010 and notOpen, and the ledger's for the rest", async () => {
  const { billErrorKey } = await import("./open-bills");
  expect(["KX004", "KX007", "KX010", "notOpen", "beforeIssue"].map((c) => billErrorKey(c as never)))
    .toEqual(["KX004", "KX007", "KX010", "notOpen", "beforeIssue"].map((c) => `business.bills.error.${c}`));
  expect(billErrorKey("KX006")).toBe("ledger.error.KX006");
});

it("offers \"+ Furnitor i ri\" for money out when the page passes addSupplier (B15)", () => {
  const html = (addSupplier?: () => Promise<never>) => renderToStaticMarkup(
    <I18nProvider initialLang="sq">
      <DraftForm layout="plain" mode="expense" data={data(true)} backHref="/expenses" savePlainDraft={vi.fn()} postDraft={vi.fn()} addSupplier={addSupplier} />
    </I18nProvider>,
  );
  expect(html(vi.fn())).toContain("+ Furnitor i ri");
  expect(html()).not.toContain("+ Furnitor i ri");
});

it("Paguaj takes today or another date in an open month, never one before the bill (B93)", async () => {
  const { payDateProblem } = await import("./open-bills");
  const { checkPostingDate } = await import("../ui");
  const posting = { today: "2026-12-03", openMonths: ["2026-11", "2026-12"], sealedMonths: [{ month: "2026-10", sealedBy: "" }] };
  const on = (date: string) => payDateProblem(checkPostingDate(date, posting), "2026-11-20");
  expect(on("03.12.2026")).toBeNull();
  expect(on("25.11.2026")).toBeNull();
  expect(on("19.11.2026")).toBe("beforeIssue");
  expect(on("15.10.2026")).toBe("date");
  expect(on("32.11.2026")).toBe("date");
  expect(payDateProblem(null, "2026-11-20")).toBe("date");
});

it("Paguaj starts again from today after another date was typed and cancelled (#209 review)", async () => {
  const { payChoice } = await import("./open-bills");
  const { checkPostingDate } = await import("../ui");
  const posting = { today: "2026-12-03", openMonths: ["2026-11", "2026-12"], sealedMonths: [] };
  const today = checkPostingDate("03.12.2026", posting);
  // 02.12.2026 was typed: whether "Anulo" closes the choice or "Paguaj" opens it again, the date is today's.
  const typed = { open: true, date: checkPostingDate("02.12.2026", posting) };
  expect(typed.date).not.toEqual(today);
  expect(payChoice(posting, false)).toEqual({ open: false, date: today });
  expect(payChoice(posting, true)).toEqual({ open: true, date: today });
  expect(payChoice(posting, true).date).toMatchObject({ date: "2026-12-03" });
});

it("a sale can be \"not paid yet\" when the page passes issueUnpaidSale (B95), and only then", () => {
  const income: FormData = {
    ...data(true),
    categories: [{ id: "sales", direction: "out", labelSq: "Shitje produktesh", labelEn: "Product sales", defaultVatCodeId: "v-out_18" }],
    vatCodes: ["out_18", "out_8", "out_exempt"].map((code) => ({ id: `v-${code}`, code })),
  };
  const draw = (on: boolean) => renderToStaticMarkup(
    <I18nProvider initialLang="sq">
      <DraftForm layout="plain" mode="income" data={income} backHref="/sales" savePlainDraft={vi.fn()} postDraft={vi.fn()}
        issueUnpaidSale={on ? vi.fn() : undefined} addCustomer={on ? vi.fn() : undefined} />
    </I18nProvider>,
  );
  expect(draw(true)).toContain("Ende s&#x27;është paguar");
  expect(draw(false)).not.toContain("Ende s&#x27;është paguar");
});
