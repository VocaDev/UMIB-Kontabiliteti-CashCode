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
export type Partner = { id: string; companyId: string; name: string; kind: PartnerKind };

export type InvoiceKind = "sales" | "purchase";
export type Invoice = {
  id: string;
  companyId: string;
  kind: InvoiceKind;
  number: string;
  partnerId: string;
  partnerName: string;
  issueDate: string;
  accountCode: string;
  netTotal: bigint;
  vatTotal: bigint;
  grossTotal: bigint;
  amountPaid: bigint; // payments up to the end of the period asked for
  amountOpen: bigint; // grossTotal - amountPaid, as in the invoice_open_amounts view
};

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
export type BalanceSheet = { assets: AmountGroup; liabilities: AmountGroup; equity: AmountGroup; currentProfit: bigint };
