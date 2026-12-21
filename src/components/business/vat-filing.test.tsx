// The VAT return in four steps on Muaji (#182).
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { parsePreview } from "../../modules/vat/return";
import { I18nProvider } from "../shell/i18n";
import { VatFiling } from "./vat-filing";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("../../modules/partners/actions", () => ({ saveSupplierNui: vi.fn() }));
vi.mock("../../modules/vat/actions", () => ({ fileVatReturn: vi.fn() }));
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));

const base = {
  period_id: "11111111-1111-4111-8111-111111111111",
  sales: { c12: "100.00", k1: "18.00", c30: "18.00" }, purchases: { c45: "50.00", k1: "4.00", c67: "4.00" },
  sales_vat: "18.00", purchase_vat: "4.00", vat_due: "14.00",
  credit_before: "0.00", to_pay: "14.00", credit_left: "0.00", credit_waits_for: null,
  problems: [], month_ended: true, filed: false, edi_ref: null, filed_at: null, ready: true,
};
const draw = (over: Record<string, unknown> = {}, canFile = true) => renderToStaticMarkup(
  <I18nProvider initialLang="sq">
    <VatFiling preview={parsePreview({ ...base, ...over })!} canFile={canFile} exports={<span>Libri i shitjeve</span>} />
  </I18nProvider>,
);

it("stops at step 1 with the supplier to fix, and offers no next step", () => {
  const html = draw({ ready: false, problems: [{ problem: "missing_supplier_nui", entry_id: "e1", entry_date: "2026-10-15", document_no: "RK-2026-0003", partner_name: "Furnitori pa NUI" }] });
  expect(html).toContain("Furnitori pa NUI nuk ka NUI (RK-2026-0003, 15.10.2026).");
  expect(html).toContain("Shto NUI");
  expect(html).not.toContain('href="/partners"');
  expect(html).not.toContain("I shkarkova");
});

it("asks for a supplier's NUI once, however many documents it has, and not from the owner (#236)", () => {
  const problem = (entry_id: string, partner_name: string) => ({ problem: "missing_supplier_nui", entry_id, entry_date: "2026-10-15", document_no: entry_id, partner_name });
  const problems = [problem("F-1", "Furnitori X"), problem("F-2", "Furnitori X"), problem("F-3", "Furnitori Y")];
  const html = draw({ ready: false, problems });
  expect(html.match(/name="nui"/g)).toHaveLength(2);
  expect(html).toContain("Furnitori X nuk ka NUI (F-2, 15.10.2026).");
  const owner = draw({ ready: false, problems }, false);
  expect(owner).not.toContain('name="nui"');
  expect(owner).toContain('href="/partners"');
});

it("says the month hasn't ended, and doesn't move on", () => {
  const html = draw({ month_ended: false, ready: false });
  expect(html).toContain("Muaji ende nuk ka përfunduar.");
  expect(html).not.toContain("I shkarkova");
});

it("with the books in order, the only next step is the download (step 2)", () => {
  const html = draw();
  expect(html).toContain("Libri i shitjeve");
  expect(html).toContain("I shkarkova");
  expect(html).not.toContain("E dorëzova në EDI");
  expect(html).not.toContain("Numri i konfirmimit nga EDI");
});

it("a filed month shows its EDI number and no form", () => {
  const html = draw({ filed: true, ready: false, edi_ref: "EDI-2026-10-778", filed_at: "2026-11-05T09:00:00+00:00" });
  expect(html).toContain("U deklarua më 05.11.2026. Numri i EDI: EDI-2026-10-778.");
  expect(html).not.toContain("I shkarkova");
  expect(html).not.toContain("<form");
});

it("lists the boxes that aren't zero by book, so the two K1 boxes stay apart", () => {
  const html = draw();
  expect(html).toContain("Shitjet, kutia K1");
  expect(html).toContain("Blerjet, kutia K1");
  expect(html).toContain("Shitjet, kutia 30");
});

it("a purchase with no supplier says so, instead of a blank name", () => {
  const html = draw({ ready: false, problems: [{ problem: "missing_supplier_nui", entry_id: "e2", entry_date: "2026-10-20", document_no: "RK-2026-0007", partner_name: null }] });
  expect(html).toContain("RK-2026-0007 (20.10.2026) është blerje pa furnitor");
  expect(html).toContain("bëjeni Storno dhe regjistrojeni sërish me furnitorin.");
  expect(html).toContain('href="/journal#entry-e2"');
  expect(html).not.toContain('href="/partners"');
});

it("names an entry with VAT that has no code, with a link to it, and says who corrects it (#385, #387)", () => {
  const problems = [{ problem: "missing_vat_code", entry_id: "e3", entry_date: "2026-10-05", document_no: "RK-2026-0001", partner_name: null }];
  const html = draw({ ready: false, problems });
  expect(html).toContain("RK-2026-0001 (05.10.2026) ka TVSH pa kod, ndaj mungon në librat e TVSH-së.");
  expect(html).toContain("regjistrojeni sërish me kodin e TVSH-së.");
  expect(html).toContain('href="/journal#entry-e3"');
  expect(html).not.toContain("I shkarkova");
  const owner = draw({ ready: false, problems }, false);
  expect(owner).toContain("E korrigjon kontabilisti ose administratori.");
  expect(owner).not.toContain("bëjeni Storno");
});

it("a declared month with VAT to pay offers to record the payment; one with nothing to pay doesn't", () => {
  const filed = { filed: true, ready: false, edi_ref: "EDI-1", filed_at: "2026-11-05T09:00:00+00:00" };
  expect(draw(filed)).toContain('href="/journal/new?vat=payment"');
  expect(draw(filed, false)).not.toContain("/journal/new");
  expect(draw({ ...filed, to_pay: "0.00", credit_before: "20.00", credit_left: "6.00" })).not.toContain("/journal/new");
});
