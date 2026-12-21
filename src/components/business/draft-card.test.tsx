// The AI draft card on Dokumentet (#214, part 2): the warnings before "Po", "Pse?" with the
// supplier's last entries, "Ndrysho" with the lines, and "Jo" for every member.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DraftCard } from "../../modules/documents/types";
import { I18nProvider } from "../shell/i18n";
import type { Lang } from "../shell/messages";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("../../modules/documents/actions", () => ({ answerQuestion: vi.fn(), approveDraft: vi.fn(), confirmUpload: vi.fn(), rejectDraftReply: vi.fn(), requestUpload: vi.fn() }));
// Vitest runs without a config file, so it doesn't know the "@/" alias.
vi.mock("@/components/shell/i18n", () => import("../shell/i18n"));
vi.mock("@/components/ui", () => import("../ui"));
vi.mock("@/lib/money", () => import("../../lib/money"));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/modules/documents/actions", () => import("../../modules/documents/actions"));
vi.mock("@/modules/ledger", () => ({ errorMessageKey: (code: string) => `ledger.error.${code}` }));

const { DraftCardView } = await import("./documents-client");

const draft: DraftCard = {
  id: "d1", companyId: "c1", documentId: "doc1", partnerName: "Libraria Dukagjini", amount: "118.00", entryDate: "2026-10-05",
  question: "Fatura e Librarisë, 118,00 €?", changed: false, reason: "Furnitori i njohur.", confidence: null, grp: "decide", hasLines: true, canChange: true,
  lines: [
    { accountCode: "6600", accountNameSq: "Materiale zyre", accountNameEn: "Office supplies", debit: "100.00", credit: "0.00", vatCode: "in_18" },
    { accountCode: "4010", accountNameSq: "Furnitorët", accountNameEn: null, debit: "0.00", credit: "118.00", vatCode: null },
  ],
  warnings: [{ code: "duplicate", entryNo: "RK-2026-0012", entryDate: "2026-10-05" }],
  lastEntries: [{ entryNo: "RK-2026-0012", entryDate: "2026-10-05", total: "118.00", accountCode: "6600", accountNameSq: "Materiale zyre", accountNameEn: "Office supplies" }],
};

const card = (canPost: boolean, lang: Lang = "sq", over: Partial<DraftCard> = {}, primary?: boolean, changeLink?: boolean, answerable?: boolean) =>
  renderToStaticMarkup(
    <I18nProvider initialLang={lang}>
      <DraftCardView draft={{ ...draft, ...over }} canPost={canPost} primary={primary} changeLink={changeLink} answerable={answerable} />
    </I18nProvider>,
  );

describe("the AI draft card", () => {
  it("shows the warning before the buttons, and both \"Po\" and \"Jo\" to an admin", () => {
    const html = card(true);
    expect(html).toContain("Kjo faturë duket e regjistruar më 05.10.2026 (RK-2026-0012).");
    expect(html.indexOf("RK-2026-0012")).toBeLessThan(html.indexOf(">Po</button>"));
    expect(html).toContain(">Po</button>");
    expect(html).toContain(">Jo</button>");
  });

  it("gives the owner \"Jo\" but not \"Po\"", () => {
    const html = card(false);
    expect(html).toContain(">Jo</button>");
    expect(html).not.toContain(">Po</button>");
    expect(html).toContain("Kontabilisti juaj e regjistron këtë.");
  });

  it("puts the supplier's last entries in \"Pse?\" and the lines in \"Ndrysho\", in the user's language", () => {
    const html = card(true, "en");
    expect(html).toContain("05.10.2026: 118,00 € (Office supplies)");
    expect(html).toContain(">Change</summary>");
    expect(html).toContain("6600 Office supplies");
    expect(html).toContain("4010 Furnitorët");
    expect(html).toContain(">No</button>");
  });

  it("fills \"Po\" only on the card asked to, so a page has one filled button (#218)", () => {
    const po = (html: string) => html.match(/<button[^>]*>Po<\/button>/)?.[0] ?? "";
    expect(po(card(true))).not.toContain("bg-action");
    expect(po(card(true, "sq", {}, true))).toContain("bg-action");
  });

  it("has no warning list and no \"Ndrysho\" lines when there is nothing to show", () => {
    const html = card(true, "sq", { warnings: [], hasLines: false, lines: [] });
    expect(html).not.toContain('aria-label="Paralajmërime"');
    expect(html).not.toContain(">Ndrysho</summary>");
  });

  it("leads to the form that corrects the bill, or says what to do when the form can't hold it", () => {
    const link = 'href="/business-documents/d1"';
    expect(card(true)).toContain(link);
    expect(card(true)).toContain("Ndryshojeni këtë faturë");
    expect(card(true, "sq", { hasLines: false, lines: [] })).toContain("Plotësojeni me dorë");
    const twoRates = card(true, "sq", { canChange: false });
    expect(twoRates).not.toContain(link);
    expect(twoRates).toContain("thoni «Jo»");
    expect(card(true, "sq", { hasLines: false, lines: [], canChange: false })).not.toContain(link);
  });

  it("tells the accountant on Për miratim that a draft was changed, without saying who did it", () => {
    expect(card(true, "sq", { changed: true })).toContain("E ndryshuat. Shtypni «Po» për ta regjistruar.");
    const sq = card(true, "sq", { changed: true }, false, false);
    expect(sq).toContain("Ky draft u ndryshua me dorë pasi e përgatiti AI-ja. Kontrolloni shumën para se ta miratoni.");
    expect(sq).not.toContain("E ndryshuat");
    const en = card(true, "en", { changed: true }, false, false);
    expect(en).toContain("This draft was changed by hand after the AI prepared it. Check the amount before you approve it.");
    expect(en).not.toContain("You changed it");
  });

  it("has no link to the form on Për miratim, which lists other clients' drafts too", () => {
    const link = 'href="/business-documents/d1"';
    expect(card(true, "sq", {}, false, false)).not.toContain(link);
    expect(card(true, "sq", { hasLines: false, lines: [] }, false, false)).not.toContain(link);
    expect(card(true, "sq", { hasLines: false, lines: [] }, false, false)).not.toContain("Plotësojeni me dorë");
  });

  it("shows what the owner was asked and answered, and who is asked answers on the card (#389)", () => {
    const asked = [
      { question: "Për çka ishte?", answer: "Miell për furrën", documentId: null, waiting: false },
      { question: "A keni faturën?", answer: null, documentId: "doc9", waiting: false },
      { question: "Sa thasë?", answer: null, documentId: null, waiting: true },
    ];
    const html = card(true, "sq", { asked });
    for (const text of ["Për çka ishte?", "Miell për furrën", 'href="/api/documents/doc9"', "Sa thasë?", "Pret përgjigjen e pronarit."]) expect(html).toContain(text);
    expect(html).not.toContain("<form");
    expect(card(true, "sq", { asked }, false, true, true)).toContain("Përgjigjja juaj");
  });
});
