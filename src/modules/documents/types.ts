// The shapes of the documents module. They follow the tables of #108 (notes/database.md,
// "Agreed in #73", row 3), so the mock and the database store return the same thing.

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
  /** ISO date. */
  entryDate: string;
  /** The plain question the AI wrote. The database leaves it empty for drafts of accountant companies. */
  question: string | null;
  /** True after the owner changed the amount or the date with "Ndrysho". */
  changed: boolean;
  /** "Pse?": the reason from ai_decisions. */
  reason: string;
  /** How sure the AI was, 0 to 100, or null. */
  confidence: number | null;
  grp: DraftGroup;
};

/** What the date field needs to guard the posting date. */
export type PostingContext = {
  today: string;
  openMonths: string[];
  sealedMonths: { month: string; sealedBy: string }[];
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
  | "posted"
  | "sealed"
  | "failed";

export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; code: DocumentsErrorCode };
