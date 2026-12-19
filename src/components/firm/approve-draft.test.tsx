// One draft opened from Për miratim (#181): the card without the link to the form of "Ndrysho", which
// opens drafts of the open company only, while this page opens any client's.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DraftCard } from "../../modules/documents/types";
import { I18nProvider } from "../shell/i18n";
import { translate, type MessageKey, type MessageVars } from "../shell/messages";

const ID = "22222222-2222-4222-8222-222222222222";
let draft: DraftCard;

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
// Vitest doesn't know the "@/" alias.
vi.mock("@/components/shell/i18n", () => import("../shell/i18n"));
vi.mock("@/components/ui", () => import("../ui"));
vi.mock("@/lib/money", () => import("../../lib/money"));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/modules/ledger", () => ({ errorMessageKey: (code: string) => `ledger.error.${code}` }));
vi.mock("@/modules/documents/actions", () => ({}));
vi.mock("@/modules/documents/approval-groups", () => import("../../modules/documents/approval-groups"));
vi.mock("@/modules/documents/approvals", () => ({
  getApprovalDraft: async () => ({ client: { id: "c1", name: "Furra Dardania", color: "red", drafts: [draft] }, draft, document: null }),
}));
vi.mock("@/modules/tenancy/queries", () => ({ resolveCompany: async () => ({ status: "ready", db: {}, memberships: [] }) }));
vi.mock("@/components/business/i18n", () => ({
  serverT: async () => ({ lang: "sq", t: (key: MessageKey, vars?: MessageVars) => translate("sq", key, vars) }),
}));
vi.mock("@/components/business/parts", () => import("../business/parts"));
vi.mock("@/components/business/documents-client", () => import("../business/documents-client"));
vi.mock("./approve-client", () => ({ AskOwner: () => null, CheckFailed: () => null }));

const { ApproveDraftScreen } = await import("./approve-draft");

const screen = async (over: Partial<DraftCard> = {}) => {
  draft = {
    id: ID, companyId: "c1", documentId: null, partnerName: "Druri Plus", amount: "118.00", entryDate: "2026-12-03",
    question: null, changed: false, reason: "", confidence: null, grp: "decide", hasLines: true, canChange: true,
    lines: [{ accountCode: "6600", accountNameSq: "Materiale zyre", accountNameEn: null, debit: "118.00", credit: "0.00", vatCode: "in_18" }],
    warnings: [], lastEntries: [], ...over,
  };
  return renderToStaticMarkup(<I18nProvider initialLang="sq">{await ApproveDraftScreen({ draftId: ID })}</I18nProvider>);
};

describe("ApproveDraftScreen", () => {
  it("shows the draft with \"Po\", but no link to the form, with lines or without", async () => {
    const html = await screen();
    expect(html).toContain("6600 Materiale zyre");
    expect(html).toContain(">Po</button>");
    expect(html).not.toContain("/business-documents/");
    expect(await screen({ hasLines: false, lines: [] })).not.toContain("/business-documents/");
  });
});
