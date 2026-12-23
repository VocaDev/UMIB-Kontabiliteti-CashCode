// The shapes of the documents module. They follow the tables of #108 (documents, entry_drafts,
// ai_decisions), so the mock and the database store return the same thing.
import type { LedgerErrorCode } from "../ledger";
import type { DraftQuestion } from "./questions";

/** documents.status: being read, waiting for the owner, recorded, rejected. */
export type DocumentStatus = "reading" | "waiting" | "done" | "rejected";

export type DocumentItem = {
  id: string;
  companyId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  status: DocumentStatus;
  /** ISO timestamp. */
  uploadedAt: string;
  /** The AI couldn't read it: the reading job's error code (#389). Only on a rejected document that failed. */
  failure?: string;
};

/** entry_drafts.grp */
export type DraftGroup = "safe" | "decide" | "ask_owner";

/** One AI draft that waits for the owner, as the card shows it. */
export type DraftCard = {
  id: string;
  companyId: string;
  documentId: string | null;
  partnerName: string;
  /** The total as a database decimal string ("120.00"). */
  amount: string;
  /** ISO date. */
  entryDate: string;
  /** The plain question the AI wrote. The database leaves it empty for drafts of accountant companies. */
  question: string | null;
  /** entry_drafts.changed: a person changed the AI's draft. */
  changed: boolean;
  /** "Pse?": entry_drafts.reason. */
  reason: string;
  /** How sure the AI was, 0 to 100 (its least sure line), or null. */
  confidence: number | null;
  grp: DraftGroup;
  /** False when the AI couldn't read the amounts: there is nothing to post, only "Ndrysho". */
  hasLines: boolean;
  /** The plain form can correct it: one VAT rate at most, and a purchase (change.ts). */
  canChange: boolean;
  /** The AI read a Z report: its totals are checked and booked as a day of the till (#330). */
  zReport?: true;
  /** "Ndrysho": the draft's lines, pre-filled, in line order. */
  lines: DraftLineView[];
  /** draft_check: the warnings before "Po". */
  warnings: DraftWarning[];
  /** draft_check: the supplier's last 3 entries, newest first, for "Pse?". */
  lastEntries: PastEntry[];
  /** What the owner was asked about this draft and what they answered (#389), oldest first. */
  asked?: DraftQuestion[];
  /** Për miratim (#181): draft_check failed, so the warnings are unknown and it never goes in a bulk approval. */
  checkFailed?: true;
};

/** entry_draft_lines, as "Ndrysho" shows them. Amounts are decimal strings. */
export type DraftLineView = {
  accountCode: string;
  accountNameSq: string;
  accountNameEn: string | null;
  debit: string;
  credit: string;
  vatCode: string | null;
};

/** vat_codes.vat_rate_code: the rate's name, never its percentage (that is configuration). */
export type VatRateCode = "standard" | "reduced" | "zero" | "exempt";

/** One warning of draft_check, never a block. Amounts are decimal strings, dates ISO. */
export type DraftWarning =
  | { code: "duplicate"; entryNo: string | null; entryDate: string | null }
  | { code: "vat_rate"; category: string; expected: VatRateCode | null; found: readonly VatRateCode[] }
  | { code: "no_nui"; supplier: string }
  | { code: "unusual_amount"; total: string; usual: string };

/** One of the supplier's posted entries, for "Pse?". */
export type PastEntry = {
  entryNo: string;
  entryDate: string;
  total: string;
  accountCode: string | null;
  accountNameSq: string | null;
  accountNameEn: string | null;
};

/** Error codes a documents action can return. The screen turns each into a translated message. */
export type DocumentsErrorCode =
  | "signedOut"
  | "invalid"
  | "notFound"
  | "fileType"
  | "fileSize"
  | "fileEmpty"
  | "duplicate"
  | "tooMany"
  | "notFailed"
  | "failed";

/** "Po" posts through the ledger's postDraft, so it returns the ledger's codes (KX010 posted, KX004/KX005 a closed month...). */
export type ApproveErrorCode = DocumentsErrorCode | LedgerErrorCode;

/** The owner's answer (#389). closed: answered, cancelled, or the draft posted or rejected meanwhile. */
export type AnswerErrorCode = "signedOut" | "invalid" | "notAllowed" | "closed" | "failed";

export type ActionResult<T = null, C = DocumentsErrorCode> = { ok: true; data: T } | { ok: false; code: C };

/** What the Dokumentet page needs. canPost: who may say "Po" (post_draft), the owner too. */
export type DocumentsPage = {
  documents: DocumentItem[];
  questions: DraftCard[];
  canPost: boolean;
};
