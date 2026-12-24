// One draft opened from Për miratim (#181), and "Ndrysho" on it (#330): of any client, not only the open one.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DraftCard } from "../../modules/documents/types";
import { I18nProvider } from "../shell/i18n";
import { translate, type MessageKey, type MessageVars } from "../shell/messages";

const ID = "22222222-2222-4222-8222-222222222222";
let draft: DraftCard;
let memberships: unknown[] = [];
const formFor: unknown[] = [];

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
vi.mock("@/modules/tenancy/queries", () => ({ resolveCompany: async () => ({ status: "ready", db: {}, company: { id: "open" }, role: "admin", memberships }) }));
vi.mock("@/components/business/i18n", () => ({
  serverT: async () => ({ lang: "sq", t: (key: MessageKey, vars?: MessageVars) => translate("sq", key, vars) }),
}));
vi.mock("@/components/business/parts", () => import("../business/parts"));
vi.mock("@/components/business/documents-client", () => import("../business/documents-client"));
vi.mock("@/components/business/change-draft", () => ({ ChangeDraft: ({ context, draftId, backHref, doneHref }: { context: { company: { id: string }; role: string }; draftId: string; backHref: string; doneHref: string }) => {
  formFor.push({ company: context.company.id, role: context.role, draftId, backHref, doneHref });
  return <p>FORM</p>;
} }));
vi.mock("./approve-client", () => ({ AskOwner: () => null, CheckFailed: () => null }));

const { ApproveChangeScreen, ApproveDraftScreen } = await import("./approve-draft");

const screen = async (over: Partial<DraftCard> = {}, Screen: typeof ApproveChangeScreen = ApproveDraftScreen) => {
  draft = {
    id: ID, companyId: "c1", documentId: null, partnerName: "Druri Plus", amount: "118.00", entryDate: "2026-12-03",
    question: null, changed: false, reason: "", confidence: null, grp: "decide", hasLines: true, canChange: true,
    lines: [{ accountCode: "6600", accountNameSq: "Materiale zyre", accountNameEn: null, debit: "118.00", credit: "0.00", vatCode: "in_18" }],
    warnings: [], lastEntries: [], ...over,
  };
  return renderToStaticMarkup(<I18nProvider initialLang="sq">{await Screen({ draftId: ID })}</I18nProvider>);
};

describe("ApproveDraftScreen", () => {
  it("shows the draft with \"Po\", and the link to the form under this page", async () => {
    const html = await screen();
    expect(html).toContain("6600 Materiale zyre");
    expect(html).toContain(">Po</button>");
    expect(html).not.toContain("/business-documents/");
    for (const over of [{}, { hasLines: false, lines: [] }]) expect(await screen(over)).toContain(`href="/approve/${ID}/change"`);
  });
});

describe("ApproveChangeScreen", () => {
  it("opens the form for the draft's own client, whichever client is open", async () => {
    memberships = [{ company: { id: "open" }, role: "admin" }, { company: { id: "c1" }, role: "accountant" }];
    expect(await screen({}, ApproveChangeScreen)).toContain("FORM");
    expect(formFor).toEqual([{ company: "c1", role: "accountant", draftId: ID, backHref: `/approve/${ID}`, doneHref: "/approve" }]);
  });

  it("shows only the draft when the user no longer belongs to that client", async () => {
    memberships = [{ company: { id: "open" }, role: "admin" }];
    expect(await screen({}, ApproveChangeScreen)).not.toContain("FORM");
  });
});
