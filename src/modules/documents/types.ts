// The shapes of the documents module. They follow the tables of #108 (documents, entry_drafts,
// ai_decisions), so the mock and the database store return the same thing.
import type { LedgerErrorCode, PaidBy } from "../ledger";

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
  /** The VAT in it (the tax lines), or null when the draft has none. */
  vat: string | null;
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
  | "failed";

/** "Po" posts through the ledger's postDraft, so it returns the ledger's codes (KX010 posted, KX004/KX005 a closed month...). */
export type ApproveErrorCode = DocumentsErrorCode | LedgerErrorCode;

export type ActionResult<T = null, C = DocumentsErrorCode> = { ok: true; data: T } | { ok: false; code: C };

/** What the Dokumentet page needs. canPost: post_draft is for admins and accountants only. */
export type DocumentsPage = {
  documents: DocumentItem[];
  questions: DraftCard[];
  canPost: boolean;
};

/** A draft as "Ndrysho" opens it in the plain form (the form's PlainInitial). */
export type DraftPrefill = {
  draftId: string;
  categoryId: string;
  partnerId: string | null;
  amount: string | null;
  vatCodeId: string | null;
  entryDate: string;
  paidBy: PaidBy | null;
  documentId: string | null;
};
