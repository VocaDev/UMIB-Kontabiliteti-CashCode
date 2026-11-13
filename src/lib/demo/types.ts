// The shapes the screens get. They follow the tables and views in notes/database.md,
// so the screens don't change when the real queries replace the demo data.
// Every amount is integer cents (bigint), never a float.

export type Period = { year: number; month: number }; // month is 1 to 12

export type Company = { id: string; name: string; nui: string };

export type AccountType = "asset" | "liability" | "equity" | "revenue" | "expense";
export type Account = { code: string; nameSq: string; nameEn: string; type: AccountType };

export type JournalLine = { lineNo: number; accountCode: string; description: string; debit: bigint; credit: bigint };
export type JournalEntry = {
  id: string;
  companyId: string;
  entryNo: string;
  entryDate: string; // ISO date, 2026-10-05
  description: string;
  lines: JournalLine[];
};

export type PartnerKind = "customer" | "supplier";
export type Partner = { id: string; companyId: string; name: string; kind: PartnerKind; nui: string | null };

export type InvoiceKind = "sales" | "purchase";
export type Invoice = {
  id: string;
  companyId: string;
  kind: InvoiceKind;
  number: string;
  partnerId: string;
  partnerName: string;
  issueDate: string;
  dueDate: string | null;
  accountCode: string;
  netTotal: bigint;
  vatTotal: bigint;
  grossTotal: bigint;
  amountPaid: bigint; // payments up to the end of the period asked for
  amountOpen: bigint; // grossTotal - amountPaid, as in the invoice_open_amounts view
  daysOverdue: number; // days past the due date at the end of the period, 0 when paid or not due
};

/** An invoice as stored, before the payments are counted. */
export type InvoiceRow = Omit<Invoice, "partnerName" | "amountPaid" | "amountOpen" | "daysOverdue">;

export type BankLine = {
  id: string;
  companyId: string;
  bookingDate: string;
  description: string;
  amount: bigint; // plus in, minus out
  matchedInvoiceId: string | null;
  matchedEntryId: string | null;
};

// One row of the trial balance. Opening and closing are debit minus credit.
export type AccountBalance = Account & { opening: bigint; debit: bigint; credit: bigint; closing: bigint };

export type AmountLine = { accountCode: string; nameSq: string; nameEn: string; amount: bigint };
export type AmountGroup = { total: bigint; lines: AmountLine[] };

export type ProfitAndLoss = { revenue: AmountGroup; expenses: AmountGroup; profit: bigint };

// Assets = liabilities + equity + profit not yet closed into equity.
// netWorth is equity + currentProfit: what is left for the owner (Çka mbetet për ju).
export type BalanceSheet = { assets: AmountGroup; liabilities: AmountGroup; equity: AmountGroup; currentProfit: bigint; netWorth: bigint };

/** Banka: the bank's balance next to the books' balance. books + unexplained = bank (spec section 3). */
export type BankLineView = BankLine & { why: Why | null };
export type BankSummary = {
  bankBalance: bigint;
  bookBalance: bigint;
  unexplained: bigint;
  matched: BankLineView[];
  unmatched: BankLineView[];
};

/** Open invoices of one partner. daysOverdue counts from the oldest due date to the end of the period. */
export type PartnerOpenAmount = {
  partnerId: string;
  partnerName: string;
  amountOpen: bigint;
  oldestDueDate: string | null;
  daysOverdue: number;
  invoices: Invoice[];
};

export type OpenTotals = { total: bigint; late: bigint; lateCount: number; count: number };

/** The partner page: invoices, payments and the open balance on one page (plan 1.4). */
export type PartnerLedger = {
  partner: Partner;
  invoices: Invoice[];
  payments: { id: string; date: string; description: string; amount: bigint; invoiceId: string }[];
  invoiced: bigint;
  paid: bigint;
  open: bigint;
};

/** The month's VAT: output VAT minus deductible VAT, due by the 20th of the next month (notes/kosovo-rules.md). */
export type VatDue = { period: Period; amount: bigint; dueDate: string };

/** A row of the vat_rates table (notes/database.md): reference data, the same for every company. rate is text, "18.00". */
export type VatRate = {
  code: "standard" | "reduced" | "zero" | "exempt";
  rate: string;
  labelSq: string;
  labelEn: string;
  validFrom: string;
  validTo: string | null;
};

// What the AI writes for the owner (questions, reasons) is content, in both languages.
export type Text = { sq: string; en: string };

/** "Pse?": the reason behind an AI decision (plan 1.1, job 8). */
export type Why = { kind: "rule" | "history" | "confidence"; text: Text; confidence: number | null };

/** A question in "Kërkon vëmendjen tuaj". The text has an {amount} placeholder. */
export type OwnerQuestion = { id: string; text: Text; note: Text; amount: bigint; why: Why };

/**
 * Muaji: one item of the close checklist or of the automatic checks. problems counts what is
 * wrong, checked how many invoices a check looked at, names who is missing something.
 */
export type CloseKey = "documents" | "questions" | "bank" | "vat" | "duplicates" | "vatRates" | "nui";
export type CloseItem = { key: CloseKey; done: boolean; problems: number; checked: number; names: string[]; href: string | null };

/** The four VAT steps (spec section 3). They stop at step 1 while a partner on a VAT invoice has no NUI. */
export type VatSteps = { due: VatDue; step: 1 | 2 | 3 | 4; blockedBy: string[] };

export type MonthClose = { checklist: CloseItem[]; checks: CloseItem[]; left: number; vat: VatSteps | null };

/** One link of the hash chain (notes/architecture.md, section 7): the hashed text, its hash and the one before. */
export type ChainLink = { seq: number; entryNo: string; entryDate: string; text: string; prevHash: string; hash: string };

/** A photo or file the owner sent, and what the AI read from it. */
export type DocumentStatus = "reading" | "waiting" | "recorded";
export type SentDocument = {
  id: string;
  fileName: string;
  sentAt: string; // 2026-10-31T09:40, Kosovo time
  status: DocumentStatus;
  readAs: { partnerName: string; amount: bigint } | null;
};

/** Shpenzimet by category. "other" holds every expense account no other category takes. */
export type ExpenseCategory = { key: "rent" | "electricity" | "suppliers" | "salaries" | "other"; total: bigint; lines: AmountLine[] };

/** A line of "Çka bëri AI-ja": an entry the AI prepared and the owner approved. */
export type AiAction = {
  entryId: string;
  entryNo: string;
  text: Text;
  category: Text;
  amount: bigint;
  approvedOn: string;
  approvedWith: "yes" | "safeGroup";
  why: Why;
};
