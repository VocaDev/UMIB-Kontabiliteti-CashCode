// MOCK ONLY, until #122 and #123 are merged. Imports kept in memory, with the shapes of
// import_batches and import_rows. The mock keeps the uploaded text itself (no Storage) and
// "runs the job" at once with mock-parse.ts. Delete this file with mock-parse.ts.
import { mockParse } from "./mock-parse";
import { fromParserOutput } from "./parser-shape";
import type { ConfirmResult, ImportStore } from "./store";
import type { StartImport } from "./schema";
import type { BankAccountOption, BatchView } from "./types";

/** The company the own-business screens show (DEMO_COMPANY_ID in src/lib/demo). */
const DEMO_COMPANY = "COMP_02";

const BANK_ACCOUNTS: BankAccountOption[] = [
  { id: "bank-procredit", label: "ProCredit Bank · XK05 1212 •••• 4421" },
  { id: "bank-teb", label: "TEB · XK05 2020 •••• 1180" },
];

type Batch = BatchView & { userId: string; bankAccountId: string | null };

export interface MockImportStore extends ImportStore {
  /** The mock's stand-in for Storage: the browser sends the file's text through a mock action. */
  receiveFile(userId: string, companyId: string, batchId: string, text: string): Promise<boolean>;
}

type Options = { isMember?: (userId: string, companyId: string) => boolean };

export function createMockImportStore({
  // Until #111 gives the demo accounts their roles, every signed-in user may open the demo company.
  isMember = (_userId, companyId) => companyId === DEMO_COMPANY,
}: Options = {}): MockImportStore {
  const batches = new Map<string, Batch>();
  const files = new Map<string, string>();

  const find = (userId: string, companyId: string, batchId: string) => {
    const b = batches.get(batchId);
    return b && isMember(userId, companyId) && b.companyId === companyId ? b : null;
  };
  const view = (b: Batch): BatchView => {
    const { userId, bankAccountId, ...rest } = b;
    void userId;
    void bankAccountId;
    return structuredClone(rest);
  };

  return {
    async bankAccounts(userId, companyId) {
      return isMember(userId, companyId) ? BANK_ACCOUNTS : [];
    },
    async prepareImport(userId, input: StartImport) {
      if (!isMember(userId, input.companyId)) return null;
      if (input.bankAccountId && !BANK_ACCOUNTS.some((a) => a.id === input.bankAccountId)) return null;
      const id = crypto.randomUUID();
      batches.set(id, {
        id,
        userId,
        companyId: input.companyId,
        kind: input.kind,
        bankAccountId: input.bankAccountId,
        fileName: input.fileName,
        status: "uploading",
        failureCode: null,
        rows: [],
        errors: [],
        summary: null,
      });
      return { batchId: id, target: { kind: "mock" } };
    },
    async receiveFile(userId, companyId, batchId, text) {
      const b = find(userId, companyId, batchId);
      if (!b || b.status !== "uploading") return false;
      files.set(batchId, text);
      return true;
    },
    async fileUploaded(userId, companyId, batchId) {
      const b = find(userId, companyId, batchId);
      const text = files.get(batchId);
      if (!b || b.status !== "uploading" || text === undefined) return false;
      // The real job runs in the Python worker and takes a few seconds; the mock reads at once.
      const parsed = mockParse(b.kind, text);
      if (parsed.ok) Object.assign(b, { status: "ready", ...fromParserOutput(parsed.importRows, parsed.summary) });
      else Object.assign(b, { status: "failed", failureCode: parsed.code });
      files.delete(batchId);
      return true;
    },
    async getBatch(userId, companyId, batchId) {
      const b = find(userId, companyId, batchId);
      return b ? view(b) : null;
    },
    async confirm(userId, companyId, batchId): Promise<ConfirmResult> {
      const b = find(userId, companyId, batchId);
      if (!b || b.status === "uploading" || b.status === "reading" || b.status === "failed") return { ok: false, code: "notFound" };
      if (b.status === "confirmed" || b.status === "cancelled") return { ok: false, code: "done" };
      if (b.errors.length) return { ok: false, code: "hasErrors" };
      b.status = "confirmed";
      return { ok: true };
    },
    async cancel(userId, companyId, batchId) {
      const b = find(userId, companyId, batchId);
      if (!b || b.status === "confirmed" || b.status === "cancelled") return false;
      b.status = "cancelled";
      return true;
    },
  };
}

// One store per server process. Kept on globalThis so a dev reload doesn't empty it.
const holder = globalThis as unknown as { __kontixImportsMock?: MockImportStore };
export const mockImportStore: MockImportStore = (holder.__kontixImportsMock ??= createMockImportStore());
