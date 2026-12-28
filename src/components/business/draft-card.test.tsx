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

const card = (canPost: boolean, lang: Lang = "sq", over: Partial<DraftCard> = {}, primary?: boolean, firm?: boolean, answerable?: boolean) =>
  renderToStaticMarkup(
    <I18nProvider initialLang={lang}>
      <DraftCardView draft={{ ...draft, ...over }} canPost={canPost} primary={primary} firm={firm} answerable={answerable} />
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

  it("puts the supplier's last entries in \"Pse?\" and the entry with debit and credit behind its own word, in the user's language", () => {
    const html = card(true, "en");
    expect(html).toContain("05.10.2026: 118,00 € (Office supplies)");
    expect(html).toContain(">The entry in the books</summary>");
    expect(html).not.toContain(">Change</summary>");
    expect(html).toContain("6600 Office supplies");
    expect(html).toContain("4010 Furnitorët");
    expect(html).toContain(">No</button>");
  });

  it("fills \"Po\" only on the card asked to, so a page has one filled button (#218)", () => {
    const po = (html: string) => html.match(/<button[^>]*>Po<\/button>/)?.[0] ?? "";
    expect(po(card(true))).not.toContain("bg-action");
    expect(po(card(true, "sq", {}, true))).toContain("bg-action");
  });

  it("lets the buttons go below the text when the reason under a disabled \"Po\" is long, so the text keeps its width (#424)", () => {
    const row = card(true, "sq", { hasLines: false, lines: [] }).match(/<li class="([^"]*)"/)?.[1] ?? "";
    expect(row).toContain("flex-wrap");
    expect(row).toContain("flex-[1_1_18rem]");
    expect(row).not.toContain("_auto]");
  });

  it("has no warning list and no \"Ndrysho\" lines when there is nothing to show", () => {
    const html = card(true, "sq", { warnings: [], hasLines: false, lines: [] });
    expect(html).not.toContain('aria-label="Paralajmërime"');
    expect(html).not.toContain(">Regjistrimi në libra</summary>");
  });

  it("leads to the form that corrects the bill, or says what to do when the form can't hold it", () => {
    const link = 'href="/business-documents/d1"';
    expect(card(true)).toContain(link);
    // One tap: "Ndrysho" is the link itself, beside Po and Jo (#330).
    expect(card(true)).toMatch(/<a [^>]*href="\/business-documents\/d1"[^>]*>Ndrysho<\/a>/);
    expect(card(true, "sq", { hasLines: false, lines: [] })).toContain("Plotësojeni me dorë");
    const twoRates = card(true, "sq", { canChange: false });
    expect(twoRates).not.toContain(link);
    expect(twoRates).toContain("thoni «Jo»");
    expect(card(true, "sq", { hasLines: false, lines: [], canChange: false })).not.toContain(link);
  });

  it("tells the accountant on Për miratim that a draft was changed, without saying who did it", () => {
    expect(card(true, "sq", { changed: true })).toContain("E ndryshuat. Shtypni «Po» për ta regjistruar.");
    const sq = card(true, "sq", { changed: true }, false, true);
    expect(sq).toContain("Ky draft u ndryshua me dorë pasi e përgatiti AI-ja. Kontrolloni shumën para se ta miratoni.");
    expect(sq).not.toContain("E ndryshuat");
    const en = card(true, "en", { changed: true }, false, true);
    expect(en).toContain("This draft was changed by hand after the AI prepared it. Check the amount before you approve it.");
    expect(en).not.toContain("You changed it");
  });

  it("opens the form under the draft on Për miratim, which lists other clients' drafts too (#330)", () => {
    for (const over of [{}, { hasLines: false, lines: [] }]) {
      const html = card(true, "sq", over, false, true);
      expect(html).toContain('href="/approve/d1/change"');
      expect(html).not.toContain('href="/business-documents/d1"');
    }
    expect(card(true, "sq", { canChange: false }, false, true)).not.toContain("/change");
  });

  it("leads a Z report to its totals, and says what to check instead of \"nothing to record\" (#330)", () => {
    const z = { zReport: true as const, canChange: false, hasLines: false, lines: [] };
    for (const firm of [true, false]) {
      const html = card(true, "sq", z, false, firm);
      expect(html).toContain(firm ? 'href="/approve/d1/change"' : 'href="/business-documents/d1"');
      expect(html).toContain("Kontrolloni totalet dhe regjistrojeni");
      expect(html).toContain("Ky është një raport Z.");
      expect(html).not.toContain("s'ka ende çfarë të regjistrohet");
    }
    expect(card(false, "sq", z)).not.toContain("Kontrolloni totalet dhe regjistrojeni");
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
    expect(card(true, "sq", { asked }, false, false, true)).toContain("Përgjigjja juaj");
  });
});
