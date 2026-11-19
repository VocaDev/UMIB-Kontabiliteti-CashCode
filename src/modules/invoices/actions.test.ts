import { beforeEach, describe, expect, it, vi } from "vitest";
import { postInvoice, saveInvoice } from "./actions";
import { formatDate } from "../../components/ui/postingDate";
import { invoiceDate, invoiceTotals, lineAmounts } from "./schema";

const { resolveCompany, readSalesInvoice, invoiceRates, selected, insertHeader, insertLines, lookup, rpc } =
  vi.hoisted(() => ({
    resolveCompany: vi.fn(), readSalesInvoice: vi.fn(), invoiceRates: vi.fn(), selected: vi.fn(),
    insertHeader: vi.fn(), insertLines: vi.fn(), lookup: vi.fn(), rpc: vi.fn(),
  }));

vi.mock("../tenancy/queries", () => ({ resolveCompany }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ set: vi.fn() }) }));
vi.mock("./form-data", () => ({
  readSalesInvoice, invoiceRates,
  salesCustomers: () => ({ eq: () => ({ maybeSingle: selected }) }),
  salesAccounts: () => ({ eq: () => ({ maybeSingle: selected }) }),
}));

const companyId = "10000000-0000-0000-0000-000000000001";
const customerId = "10000000-0000-0000-0000-000000000002";
const accountId = "10000000-0000-0000-0000-000000000003";
const invoiceId = "10000000-0000-0000-0000-000000000004";
const rateId = "10000000-0000-0000-0000-000000000005";
const date = invoiceDate();
const line = { description: "Bread", quantity: "1,005", unitPrice: "1.00", rateId };
const input = { companyId, customerId, accountId, issueDate: date, dueDate: date, requestId: invoiceId, lines: [line] };
const draft = { id: invoiceId, status: "draft", partner_id: customerId, partner: { kind: "customer" },
  issue_date: date, invoice_lines: [{ vat_rate_id: rateId }] };
const company = { id: companyId, vat_registered: true };
const invoiceTable = {
  insert: insertHeader, select: () => invoiceTable, eq: () => invoiceTable, maybeSingle: lookup,
};
const db = { rpc, from: (table: string) => table === "invoices" ? invoiceTable : { insert: insertLines } };

beforeEach(() => {
  vi.resetAllMocks();
  resolveCompany.mockResolvedValue({ status: "ready", role: "accountant", company, db });
  selected.mockResolvedValue({ data: { id: accountId } });
  invoiceRates.mockResolvedValue([{ id: rateId, rate: "18.00" }]);
  insertHeader.mockResolvedValue({ error: null });
  insertLines.mockResolvedValue({ error: null });
  lookup.mockResolvedValue({ data: { ...draft, due_date: date, invoice_lines: [] } });
});

describe("sales invoice writes", () => {
  it("rejects missing and out-of-company customers before inserting any row", async () => {
    expect(await saveInvoice({ ...input, customerId: "" })).toEqual({ ok: false, code: "customer" });
    expect(resolveCompany).not.toHaveBeenCalled();
    selected.mockResolvedValueOnce({ data: null });
    expect(await saveInvoice(input)).toEqual({ ok: false, code: "customer" });
    expect(insertHeader).not.toHaveBeenCalled();
    expect(insertLines).not.toHaveBeenCalled();
  });

  it("stores rounded amounts and ignores submitted VAT for a non-registered company", async () => {
    expect(await saveInvoice({ ...input, dueDate: formatDate(date) })).toEqual({ ok: true, invoiceId });
    expect(insertHeader).toHaveBeenCalledWith(expect.objectContaining({ due_date: date }));
    expect(insertLines).toHaveBeenLastCalledWith([expect.objectContaining({
      quantity: "1.005", vat_rate_id: rateId, net: "1.01", vat: "0.18",
    })]);
    resolveCompany.mockResolvedValue({ status: "ready", role: "admin", company: { ...company, vat_registered: false }, db });
    invoiceRates.mockResolvedValue([]);
    expect(await saveInvoice(input)).toEqual({ ok: true, invoiceId });
    expect(insertLines).toHaveBeenLastCalledWith([expect.objectContaining({ vat_rate_id: null, net: "1.01", vat: "0.00" })]);
  });

  it("reopens the same draft after a retried save", async () => {
    insertHeader.mockResolvedValue({ error: { code: "23505" } });
    lookup.mockResolvedValue({ data: draft });
    expect(await saveInvoice(input)).toEqual({ ok: true, invoiceId });
    expect(insertLines).not.toHaveBeenCalled();
  });

  it("checks the active company and the posting role", async () => {
    expect(await postInvoice(customerId, invoiceId)).toEqual({ ok: false, code: "companyChanged" });
    resolveCompany.mockResolvedValue({ status: "ready", role: "owner", company, db });
    expect(await postInvoice(companyId, invoiceId)).toEqual({ ok: false, code: "KX006" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("posts the existing draft and treats repeats and a concurrent duplicate as success", async () => {
    const posted = { ...draft, status: "posted" };
    readSalesInvoice.mockResolvedValueOnce(draft).mockResolvedValueOnce(posted);
    rpc.mockResolvedValueOnce({ error: null });
    expect(await postInvoice(companyId, invoiceId)).toEqual({ ok: true, invoiceId });
    expect(await postInvoice(companyId, invoiceId)).toEqual({ ok: true, invoiceId });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("post_invoice", { p_invoice_id: invoiceId });
    readSalesInvoice.mockResolvedValueOnce(draft).mockResolvedValueOnce(posted);
    rpc.mockResolvedValueOnce({ error: { message: "KX010" } });
    expect(await postInvoice(companyId, invoiceId)).toEqual({ ok: true, invoiceId });
  });

  it("reports the missing posting function without discarding the draft", async () => {
    readSalesInvoice.mockResolvedValue(draft);
    rpc.mockResolvedValue({ error: { code: "PGRST202" } });
    expect(await postInvoice(companyId, invoiceId)).toEqual({ ok: false, code: "postingUnavailable" });
  });
});

it("rounds each VAT line half up before summing, in exact cents", () => {
  const half = lineAmounts({ quantity: "2", unitPrice: "0.25" }, "5.00");
  const exempt = lineAmounts({ quantity: "0.500", unitPrice: "0.01" }, "0.00");
  expect(invoiceTotals([half, half, exempt])).toEqual({ net: BigInt(101), vat: BigInt(6), gross: BigInt(107) });
});
