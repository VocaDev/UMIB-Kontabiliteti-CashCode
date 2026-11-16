// MOCK ONLY, until #107 and #108 are merged. An in-memory store with the shapes of the
// real tables. Every company starts with a few made-up documents and drafts, dated last month.
// It lives on the server only and is lost on restart. Delete this file when store.ts
// points at the database.
import type { DocumentsStore, NewDocument, PostResult } from "./store";
import type { DocumentItem, DraftCard, PostingContext } from "./types";

type Doc = DocumentItem & { visible: boolean };
type Draft = DraftCard & { status: "draft" | "posted" | "rejected" };
type Company = { docs: Doc[]; drafts: Draft[] };

const pad = (n: number) => String(n).padStart(2, "0");

/** Today in Kosovo, as an ISO date. */
export function kosovoToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Belgrade" }).format(now);
}

function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

/** The current and the previous month are open; the one before is sealed. */
export function mockPostingContext(today: string): PostingContext {
  const current = today.slice(0, 7);
  return {
    today,
    openMonths: [shiftMonth(current, -1), current],
    sealedMonths: [{ month: shiftMonth(current, -2), sealedBy: "Kontabilisti" }],
  };
}

function seed(companyId: string, today: string): Company {
  const last = shiftMonth(today.slice(0, 7), -1);
  const at = (day: number, time: string) => `${last}-${pad(day)}T${time}:00+01:00`;
  const doc = (id: string, fileName: string, mimeType: string, status: Doc["status"], uploadedAt: string): Doc => ({
    id,
    companyId,
    fileName,
    mimeType,
    sizeBytes: 480_000,
    status,
    uploadedAt,
    visible: true,
  });
  return {
    docs: [
      doc("doc-5", "z-raporti.jpg", "image/jpeg", "reading", at(28, "19:05")),
      doc("doc-4", "fatura-qiraja.jpg", "image/jpeg", "waiting", at(27, "09:12")),
      doc("doc-3", "keds-rryma.pdf", "application/pdf", "waiting", at(25, "14:40")),
      doc("doc-2", "kupon-karburant.jpg", "image/jpeg", "done", at(20, "08:31")),
      doc("doc-1", "foto-e-paqarte.jpg", "image/jpeg", "rejected", at(18, "17:50")),
    ],
    drafts: [
      {
        id: "draft-4",
        companyId,
        documentId: "doc-4",
        partnerName: "Pronat Gashi SH.P.K.",
        amount: "120.00",
        entryDate: `${last}-27`,
        question: "Fatura e qirasë, 120,00 € nga Pronat Gashi SH.P.K.?",
        reason: "E njëjta qira si në dy muajt e kaluar, nga i njëjti furnitor dhe me të njëjtën shumë.",
        confidence: 96,
        grp: "decide",
        status: "draft",
      },
      {
        id: "draft-3",
        companyId,
        documentId: "doc-3",
        partnerName: "KEDS",
        amount: "221.48",
        entryDate: `${last}-25`,
        question: "Fatura e rrymës, 221,48 € nga KEDS?",
        reason: "Shuma dhe numri i faturës përputhen. TVSH-ja 8% është lexuar nga fatura.",
        confidence: 88,
        grp: "decide",
        status: "draft",
      },
    ],
  };
}

export function createMockStore(today: () => string = () => kosovoToday()): DocumentsStore {
  const companies = new Map<string, Company>();
  let next = 1;

  const company = (id: string) => {
    let c = companies.get(id);
    if (!c) {
      c = seed(id, today());
      companies.set(id, c);
    }
    return c;
  };
  const strip = (d: Doc): DocumentItem => {
    const { visible, ...item } = d;
    void visible;
    return item;
  };
  const card = (d: Draft): DraftCard => {
    const { status, ...item } = d;
    void status;
    return item;
  };

  return {
    async listDocuments(companyId) {
      return company(companyId).docs.filter((d) => d.visible).map(strip);
    },
    async listOpenDrafts(companyId) {
      return company(companyId).drafts.filter((d) => d.status === "draft").map(card);
    },
    async postingContext() {
      return mockPostingContext(today());
    },
    async addDocument(doc: NewDocument) {
      const id = `upload-${next++}`;
      company(doc.companyId).docs.unshift({
        id,
        companyId: doc.companyId,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        sizeBytes: doc.sizeBytes,
        status: "reading",
        uploadedAt: new Date().toISOString(),
        visible: false,
      });
      return { id, target: null };
    },
    async markUploaded(companyId, documentId) {
      const d = company(companyId).docs.find((x) => x.id === documentId);
      if (!d) return false;
      d.visible = true;
      return true;
    },
    async changeDraft(companyId, draftId, change) {
      const d = company(companyId).drafts.find((x) => x.id === draftId && x.status === "draft");
      if (!d) return false;
      d.amount = change.amount;
      d.entryDate = change.entryDate;
      d.question = null;
      return true;
    },
    async postDraft(companyId, draftId): Promise<PostResult> {
      const c = company(companyId);
      const d = c.drafts.find((x) => x.id === draftId);
      if (!d) return { ok: false, code: "notFound" };
      if (d.status === "posted") return { ok: false, code: "posted" };
      const ctx = mockPostingContext(today());
      if (ctx.sealedMonths.some((s) => s.month === d.entryDate.slice(0, 7))) return { ok: false, code: "sealed" };
      d.status = "posted";
      const doc = c.docs.find((x) => x.id === d.documentId);
      if (doc) doc.status = "done";
      return { ok: true };
    },
  };
}

// One store per server process. Kept on globalThis so a dev reload doesn't empty it.
const holder = globalThis as unknown as { __kontixDocumentsMock?: DocumentsStore };
export const mockStore: DocumentsStore = (holder.__kontixDocumentsMock ??= createMockStore());
