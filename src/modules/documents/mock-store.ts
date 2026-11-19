// MOCK ONLY, until the page knows the user's company (#109, PR #151). An in-memory store with
// the shapes of the real tables (supabase-store.ts reads them). Every company starts with a few made-up documents and drafts, dated last month.
// It lives on the server only and is lost on restart. Delete this file when store.ts
// points at the database.
import { kosovoToday } from "./dates";
import type { AddResult, DocumentsStore, NewDocument } from "./store";
import type { DocumentItem, DraftCard } from "./types";

type Draft = DraftCard & { status: "draft" | "posted" | "rejected" };
export type MockCompany = { docs: DocumentItem[]; drafts: Draft[] };

/** The company the own-business screens show (DEMO_COMPANY_ID in src/lib/demo). */
const DEMO_COMPANY = "COMP_02";

const pad = (n: number) => String(n).padStart(2, "0");


function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

/** The current and the previous month are open; the one before is sealed. */
export function mockPostingContext(today: string) {
  const current = today.slice(0, 7);
  return {
    today,
    openMonths: [shiftMonth(current, -1), current],
    sealedMonths: [{ month: shiftMonth(current, -2), sealedBy: "Kontabilisti" }],
  };
}

export function defaultSeed(companyId: string, today: string): MockCompany {
  const last = shiftMonth(today.slice(0, 7), -1);
  const at = (day: number, time: string) => `${last}-${pad(day)}T${time}:00+01:00`;
  const doc = (id: string, fileName: string, mimeType: string, status: DocumentItem["status"], uploadedAt: string): DocumentItem => ({
    id,
    companyId,
    fileName,
    mimeType,
    sizeBytes: 480_000,
    status,
    uploadedAt,
  });
  const draft = (d: Omit<Draft, "companyId" | "changed" | "status" | "grp">): Draft => ({
    ...d,
    companyId,
    changed: false,
    grp: "decide",
    status: "draft",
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
      draft({
        id: "draft-4",
        documentId: "doc-4",
        partnerName: "Pronat Gashi SH.P.K.",
        amount: "120.00",
        entryDate: `${last}-27`,
        question: "Fatura e qirasë, 120,00 € nga Pronat Gashi SH.P.K.?",
        reason: "E njëjta qira si në dy muajt e kaluar, nga i njëjti furnitor dhe me të njëjtën shumë.",
        confidence: 96,
      }),
      draft({
        id: "draft-3",
        documentId: "doc-3",
        partnerName: "KEDS",
        amount: "221.48",
        entryDate: `${last}-25`,
        question: "Fatura e rrymës, 221,48 € nga KEDS?",
        reason: "Shuma dhe numri i faturës përputhen. TVSH-ja 8% është lexuar nga fatura.",
        confidence: 88,
      }),
    ],
  };
}

type Options = {
  today?: () => string;
  /** Who belongs to which company. The database store gets this from RLS. */
  isMember?: (userId: string, companyId: string) => boolean;
  seed?: (companyId: string, today: string) => MockCompany;
};

export function createMockStore({
  today = () => kosovoToday(),
  // Until #111 gives the demo accounts their roles, every signed-in user may open the demo company.
  isMember = (_userId, companyId) => companyId === DEMO_COMPANY,
  seed = defaultSeed,
}: Options = {}): DocumentsStore {
  const companies = new Map<string, MockCompany>();
  const hashes = new Map<string, Set<string>>();

  /** The company's data, or null when the user isn't a member: the mock's stand-in for RLS. */
  const company = (userId: string, id: string): MockCompany | null => {
    if (!isMember(userId, id)) return null;
    let c = companies.get(id);
    if (!c) {
      c = seed(id, today());
      companies.set(id, c);
    }
    return c;
  };
  const card = (d: Draft): DraftCard => {
    const { status, ...item } = d;
    void status;
    return item;
  };

  return {
    async listDocuments(userId, companyId) {
      return [...(company(userId, companyId)?.docs ?? [])];
    },
    async listQuestions(userId, companyId) {
      return (company(userId, companyId)?.drafts ?? []).filter((d) => d.status === "draft" && d.grp !== "safe").map(card);
    },
    async role(userId, companyId) {
      // The demo user posts their own drafts, as an admin of an own-business company does.
      return company(userId, companyId) ? "admin" : null;
    },
    async prepareUpload(userId, companyId) {
      if (!company(userId, companyId)) return null;
      return { id: crypto.randomUUID(), target: null };
    },
    async addDocument(userId, doc: NewDocument): Promise<AddResult> {
      const c = company(userId, doc.companyId);
      if (!c) return { ok: false, code: "notFound" };
      // As the database: the same file (file_sha256) twice in one company is refused.
      if (hashes.get(doc.companyId)?.has(doc.fileSha256)) return { ok: false, code: "duplicate" };
      hashes.set(doc.companyId, (hashes.get(doc.companyId) ?? new Set()).add(doc.fileSha256));
      // The mock has no stored file to read the type and size from.
      c.docs.unshift({ id: doc.id, companyId: doc.companyId, fileName: doc.fileName, mimeType: "", sizeBytes: 0, status: "reading", uploadedAt: new Date().toISOString() });
      return { ok: true };
    },
    async postDraft(userId, companyId, draftId) {
      // The ledger's codes, as post_draft gives them: KX006 no such draft for this user,
      // KX010 already posted, KX004 a sealed month.
      const c = company(userId, companyId);
      const d = c?.drafts.find((x) => x.id === draftId);
      if (!c || !d) return { ok: false, code: "KX006" };
      if (d.status === "posted") return { ok: false, code: "KX010" };
      if (mockPostingContext(today()).sealedMonths.some((s) => s.month === d.entryDate.slice(0, 7))) {
        return { ok: false, code: "KX004" };
      }
      d.status = "posted";
      const doc = c.docs.find((x) => x.id === d.documentId);
      if (doc) doc.status = "done";
      return { ok: true, data: { entryId: crypto.randomUUID() } };
    },
  };
}

// One store per server process. Kept on globalThis so a dev reload doesn't empty it.
const holder = globalThis as unknown as { __kontixDocumentsMock?: DocumentsStore };
export const mockStore: DocumentsStore = (holder.__kontixDocumentsMock ??= createMockStore());
