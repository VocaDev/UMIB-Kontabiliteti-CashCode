// DEMO ONLY. Everything here is made up for the screens of #79 and is not in data/seed/.
// The extra rows belong to Dardania Logistics (COMP_02) in October 2026. Every extra
// invoice has its balanced journal entry, so every total still comes from the books.
// Delete this file when the screens read the database (#80).
import { toCents } from "../money";
import type { Seed } from "./seed";
import type { AiAction, BankLine, InvoiceRow, JournalEntry, OwnerQuestion, Partner, Period, SentDocument, VatRate, Why } from "./types";

// The company and month the own-business screens show. Dardania Logistics has an
// unpaid supplier invoice and a bank line that isn't in the books yet.
// TODO(#66, #80): the company comes from the signed-in user, the month from the period picker.
export const DEMO_COMPANY_ID = "COMP_02";
export const DEMO_PERIOD: Period = { year: 2026, month: 10 };
const COMPANY = DEMO_COMPANY_ID;

// The seed has no NUIs. Vlera Trading stays without one, so the VAT steps on Muaji stop (plan 2.6).
const NUIS: Record<string, string | null> = { PART_01: "811402211", PART_02: "811776540", PART_03: null, PART_04: "811330457" };
const DUE_DATES: Record<string, string> = {
  "INV-2026-001": "2026-10-20",
  "INV-2026-002": "2026-10-25",
  "INV-2026-003": "2026-10-27",
  "INV-2026-004": "2026-11-14",
};

const partner = (id: string, name: string, kind: Partner["kind"], nui: string): Partner => ({ id, companyId: COMPANY, name, kind, nui });
const PARTNERS: Partner[] = [
  partner("DEMO-PART-1", "Prona Shala SH.P.K.", "supplier", "811234567"),
  partner("DEMO-PART-2", "Energji Kos SH.A.", "supplier", "810556123"),
  partner("DEMO-PART-3", "Market Fusha SH.P.K.", "customer", "811558907"),
  partner("DEMO-PART-4", "Hotel Bjeshka SH.P.K.", "customer", "811870214"),
];

type Row = InvoiceRow;
const invoice = (id: string, partnerId: string, kind: Row["kind"], issueDate: string, dueDate: string, accountCode: string, net: string, vat: string): Row => ({
  id,
  companyId: COMPANY,
  kind,
  number: id,
  partnerId,
  issueDate,
  dueDate,
  accountCode,
  netTotal: toCents(net),
  vatTotal: toCents(vat),
  grossTotal: toCents(net) + toCents(vat),
});
const INVOICES: Row[] = [
  invoice("DEMO-INV-1", "DEMO-PART-1", "purchase", "2026-10-01", "2026-10-10", "6020", "400.00", "72.00"),
  invoice("DEMO-INV-2", "DEMO-PART-4", "sales", "2026-10-02", "2026-10-16", "7020", "800.00", "144.00"),
  invoice("DEMO-INV-3", "DEMO-PART-3", "sales", "2026-10-20", "2026-11-19", "7020", "1500.00", "270.00"),
  invoice("DEMO-INV-4", "DEMO-PART-2", "purchase", "2026-10-25", "2026-11-10", "6200", "180.00", "14.40"),
];

const entry = (id: string, entryDate: string, description: string, lines: [string, string, string][]): JournalEntry => ({
  id,
  companyId: COMPANY,
  entryNo: id,
  entryDate,
  description,
  lines: lines.map(([accountCode, debit, credit], i) => ({ lineNo: i + 1, accountCode, description, debit: toCents(debit), credit: toCents(credit) })),
});
const ENTRIES: JournalEntry[] = [
  entry("DEMO-JRN-1", "2026-10-01", "Rent October (Prona Shala)", [["6020", "400.00", "0"], ["4710", "72.00", "0"], ["4010", "0", "472.00"]]),
  entry("DEMO-JRN-2", "2026-10-02", "Transport services (Hotel Bjeshka)", [["2410", "944.00", "0"], ["7020", "0", "800.00"], ["4720", "0", "144.00"]]),
  entry("DEMO-JRN-3", "2026-10-06", "Rent paid (Prona Shala)", [["4010", "472.00", "0"], ["2610", "0", "472.00"]]),
  entry("DEMO-JRN-4", "2026-10-20", "Transport services (Market Fusha)", [["2410", "1770.00", "0"], ["7020", "0", "1500.00"], ["4720", "0", "270.00"]]),
  entry("DEMO-JRN-5", "2026-10-25", "Electricity October (Energji Kos)", [["6200", "180.00", "0"], ["4710", "14.40", "0"], ["4010", "0", "194.40"]]),
];

const BANK_LINES: BankLine[] = [
  {
    id: "DEMO-BNK-1",
    companyId: COMPANY,
    bookingDate: "2026-10-06",
    description: "Payment sent - PRONA QIRA",
    amount: toCents("-472.00"),
    matchedInvoiceId: "DEMO-INV-1",
    matchedEntryId: "DEMO-JRN-3",
  },
];

export function addDemoOnly(base: Seed): Seed {
  return {
    ...base,
    partners: [...base.partners.map((p) => (p.id in NUIS ? { ...p, nui: NUIS[p.id] } : p)), ...PARTNERS],
    invoices: [...base.invoices.map((i) => ({ ...i, dueDate: DUE_DATES[i.id] ?? i.dueDate })), ...INVOICES],
    entries: [...base.entries, ...ENTRIES],
    bankLines: [...base.bankLines, ...BANK_LINES],
  };
}

/** The AI's open questions for the owner of Dardania Logistics. A question about a bank line takes its amount from it. */
type QuestionRow = Omit<OwnerQuestion, "amount"> & ({ amount: string } | { bankLineId: string });
export const QUESTIONS: QuestionRow[] = [
  {
    id: "Q1",
    bankLineId: "BNK-005",
    text: { sq: "{amount} € dalje nga banka më 28.10.2026: për çfarë ishte?", en: "{amount} € out of the bank on 28.10.2026: what was it for?" },
    note: { sq: "Nuk ka asnjë faturë për këtë shumë.", en: "There is no invoice for this amount." },
    why: {
      kind: "rule",
      text: {
        sq: "Asnjë faturë, asnjë rregull dhe asnjë lëvizje e ngjashme më parë. AI-ja nuk hamendëson: ju pyet.",
        en: "No invoice, no rule and no similar movement before. The AI does not guess: it asks you.",
      },
      confidence: null,
    },
  },
  {
    id: "Q2",
    amount: "236.00",
    text: { sq: "Servis Ibri, {amount} €: riparimi i kamionit?", en: "Servis Ibri, {amount} €: the truck repair?" },
    note: { sq: "Furnitor i ri. NUI nuk u lexua nga fotoja.", en: "A new supplier. The NUI could not be read from the photo." },
    why: {
      kind: "rule",
      text: {
        sq: "Furnitor i ri: 3 faturat e para nga një furnitor i kontrolloni gjithmonë ju.",
        en: "A new supplier: you always check the first 3 invoices from a supplier.",
      },
      confidence: 62,
    },
  },
  {
    id: "Q3",
    amount: "472.00",
    text: { sq: "Fatura e qirasë për nëntor, {amount} € nga Prona Shala SH.P.K.?", en: "The rent invoice for November, {amount} € from Prona Shala SH.P.K.?" },
    note: { sq: "E njëjta si çdo muaj. Regjistrohet si: Qiraja.", en: "The same as every month. Booked as: Rent." },
    why: {
      kind: "history",
      text: {
        sq: "Fatura e tetorit nga Prona Shala u regjistrua si qira. Ju pyet sepse kjo faturë erdhi pa numër fature.",
        en: "The October invoice from Prona Shala was booked as rent. It asks you because this invoice came without an invoice number.",
      },
      confidence: 91,
    },
  },
];

// Both seed companies book VAT, so both are VAT-registered. October's VAT is not filed yet.
// TODO(#80): companies.vat_registered and the filed VAT returns.
export const VAT_REGISTERED = new Set(["COMP_01", "COMP_02"]);
export const VAT_FILED = new Set<string>();

// The VAT rates are configuration (AGENTS.md, invariant 6), and the seed has none. They live in
// the vat_rates rows of supabase/migrations/20261106130200_partners_invoices_bank.sql. This is
// a copy of those rows; a test in demo.test.ts fails when it differs from the migration.
// The copy goes away with the rest of the demo data, when the screens read vat_rates (#80).
const vatRate = (code: VatRate["code"], rate: string, labelSq: string, labelEn: string): VatRate => ({
  code,
  rate,
  labelSq,
  labelEn,
  validFrom: "2015-09-01",
  validTo: null,
});
export const VAT_RATES: VatRate[] = [
  vatRate("standard", "18.00", "Norma standarde 18%", "Standard rate 18%"),
  vatRate("reduced", "8.00", "Norma e reduktuar 8%", "Reduced rate 8%"),
  vatRate("zero", "0.00", "Norma zero, me të drejtë kreditimi", "Zero rate, with input VAT credit"),
  vatRate("exempt", "0.00", "E liruar, pa të drejtë kreditimi", "Exempt, no input VAT credit"),
];

/** Why the AI matched a bank line ("Pse?" on Banka). */
export const BANK_REASONS: Record<string, Why> = {
  "BNK-004": {
    kind: "confidence",
    text: { sq: "Shuma dhe numri i faturës INV-2026-003 në përshkrimin e bankës përputhen.", en: "The amount and the invoice number INV-2026-003 in the bank description match." },
    confidence: 99,
  },
  "DEMO-BNK-1": {
    kind: "rule",
    text: { sq: "Rregulli juaj: çdo „PRONA QIRA” në bankë shkon te qiraja.", en: "Your rule: every “PRONA QIRA” in the bank goes to rent." },
    confidence: null,
  },
};

/** What the owner sent. A recorded one points to its invoice, one waiting for the owner to its question. */
type DocumentRow = Pick<SentDocument, "id" | "fileName" | "sentAt" | "status"> & { invoiceId?: string; questionId?: string; partnerName?: string };
export const DOCUMENTS: DocumentRow[] = [
  { id: "DOC-5", fileName: "IMG_2055.jpg", sentAt: "2026-10-31T09:40", status: "reading" },
  { id: "DOC-4", fileName: "servis-ibri.jpg", sentAt: "2026-10-30T16:12", status: "waiting", questionId: "Q2", partnerName: "Servis Ibri" },
  { id: "DOC-3", fileName: "prona-nentor.pdf", sentAt: "2026-10-30T08:05", status: "waiting", questionId: "Q3", partnerName: "Prona Shala SH.P.K." },
  { id: "DOC-2", fileName: "energji-kos-10.pdf", sentAt: "2026-10-26T10:20", status: "recorded", invoiceId: "DEMO-INV-4" },
  { id: "DOC-1", fileName: "vlera-1015.pdf", sentAt: "2026-10-15T11:02", status: "recorded", invoiceId: "INV-2026-004" },
];

/** What the AI prepared in the last week of October and the owner approved. The amount comes from the entry. */
export const AI_ACTIONS: Omit<AiAction, "amount" | "entryNo">[] = [
  {
    entryId: "DEMO-JRN-5",
    text: { sq: "Energji Kos, rryma e tetorit", en: "Energji Kos, October electricity" },
    category: { sq: "Rryma", en: "Electricity" },
    approvedOn: "2026-10-26",
    approvedWith: "yes",
    why: {
      kind: "history",
      text: { sq: "Si faturat e mëparshme nga Energji Kos: rryma, TVSH 8%.", en: "Like the earlier invoices from Energji Kos: electricity, 8% VAT." },
      confidence: 97,
    },
  },
  {
    entryId: "JRN-008",
    text: { sq: "Pagesa nga Albanian Transport Corp", en: "Payment from Albanian Transport Corp" },
    category: { sq: "Pagesë e faturës INV-2026-003", en: "Payment of invoice INV-2026-003" },
    approvedOn: "2026-10-27",
    approvedWith: "yes",
    why: {
      kind: "confidence",
      text: { sq: "Shuma dhe numri i faturës në përshkrimin e bankës përputhen.", en: "The amount and the invoice number in the bank description match." },
      confidence: 99,
    },
  },
  {
    entryId: "DEMO-JRN-3",
    text: { sq: "Prona Shala, pagesa e qirasë", en: "Prona Shala, rent payment" },
    category: { sq: "Qiraja", en: "Rent" },
    approvedOn: "2026-10-27",
    approvedWith: "safeGroup",
    why: {
      kind: "rule",
      text: {
        sq: "Rregulli juaj: çdo „PRONA QIRA” në bankë shkon te qiraja. Rregulli vetëm e përgatit draftin; ju e miratuat.",
        en: "Your rule: every “PRONA QIRA” in the bank goes to rent. The rule only prepares the draft; you approved it.",
      },
      confidence: null,
    },
  },
];
