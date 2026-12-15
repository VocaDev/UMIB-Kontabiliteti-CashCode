import { Children, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BankMatching, MatchLine, Suggestion } from "../../modules/bank/matching";
import { I18nProvider } from "../shell/i18n";
import { translate, type Lang } from "../shell/messages";
import { BankMatchingView } from "./bank-matching";
import { AcceptSafeButton, AcceptSafeView } from "./bank-matching-client";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
// The buttons call the server actions; they are not needed to draw the screen.
vi.mock("../../modules/bank/matching-actions", () => ({ confirmMatch: vi.fn(), acceptSafeMatches: vi.fn(), askClient: vi.fn() }));
// Vitest runs without a config file, so it doesn't know the "@/" alias that these files use.
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));
vi.mock("@/components/ui", async () => await import("../ui"));

const cents = (value: number) => BigInt(value);
const suggestion = (over: Partial<Suggestion> = {}): Suggestion => ({
  kind: "invoice", invoiceId: "inv1", entryId: null, documentNo: "SH-2026-0001", partnerName: "Liria Retailers", grp: "safe", ...over,
});
const line = (over: Partial<MatchLine> = {}): MatchLine => ({
  id: "l1", bankAccountId: "b1", bookingDate: "2026-11-02", amount: cents(11800), reference: "REF-001", counterparty: "Liria Retailers",
  description: "Pagesë fature SH-2026-0001", reconciled: false, waiting: false, question: null, suggestions: [suggestion()], ...over,
});
const matching = (over: Partial<BankMatching> = {}): BankMatching => ({
  accounts: [{ id: "b1", bankName: "ProCredit" }], statementBalance: cents(31800), booksBalance: cents(20000), unreconciled: cents(11800),
  open: [
    line(),
    line({ id: "l2", description: null, reference: null, suggestions: [suggestion({ invoiceId: "inv2", documentNo: "SH-2026-0002", grp: "decide" })] }),
    line({ id: "l3", description: "Kafe", suggestions: [] }),
  ],
  matched: [], ...over,
});
const render = (data: BankMatching, canMatch = true, lang: Lang = "sq", canAsk = true) =>
  renderToStaticMarkup(
    <I18nProvider initialLang={lang}>
      <BankMatchingView matching={data} companyId="c1" canMatch={canMatch} canAsk={canAsk} t={(key, vars) => translate(lang, key, vars)} />
    </I18nProvider>,
  ).replace(/<[^>]+>/g, " ").replace(/[  ]/g, " ").replace(/\s+/g, " ");

describe("BankMatchingView", () => {
  it("shows each line's statement text (F11), its group and a Lidhe per suggestion", () => {
    const text = render(matching());
    expect(text).toContain("Pagesë fature SH-2026-0001");
    expect(text).toContain("Kafe");
    expect(text).toContain("Përputhje e sigurt");
    expect(text).toContain("Kërkon vendimin tuaj");
    expect(text).toContain("Pa asnjë gjurmë në libra");
    expect(text.match(/Lidhe/g)).toHaveLength(2);
  });

  it("counts only the safe lines on Prano të sigurtat", () => {
    expect(render(matching())).toContain("Prano të sigurtat (1)");
    expect(render(matching({ open: [line({ suggestions: [suggestion({ grp: "decide" })] })] }))).not.toContain("Prano të sigurtat");
  });

  it("shows the difference as statement minus books, 0 when everything is linked", () => {
    // Money is drawn with the cents in their own span, so the text has a space before them.
    expect(render(matching())).toMatch(/Diferenca, ekstrakti minus librat 118 ?,00/);
    expect(render(matching({ booksBalance: cents(31800), unreconciled: cents(0), open: [] }))).toMatch(/Diferenca, ekstrakti minus librat 0 ?,00/);
  });

  it("gives the owner the lines without the buttons", () => {
    const text = render(matching(), false);
    expect(text).toContain("Pagesë fature SH-2026-0001");
    expect(text).not.toContain("Lidhe");
    expect(text).not.toContain("Prano të sigurtat");
  });

  it("says when no statement was imported, in English too", () => {
    expect(render(matching({ statementBalance: null }), true, "en")).toContain("No statement imported yet");
  });

  it("asks the client about an open line, then shows Pret përgjigje, then the answer (#355)", () => {
    const question = { question: "Për çfarë ishte?", asked_at: "2026-11-03T09:00:00Z", answer: null, answered_at: null };
    const one = (over: Partial<MatchLine>) => matching({ open: [line(over)] });
    expect(render(one({}))).toContain("Pyet klientin");
    const waiting = render(one({ waiting: true, question }));
    expect(waiting).toContain("Pret përgjigje");
    expect(waiting).toContain("Pyetja: Për çfarë ishte?");
    expect(waiting).toContain("Lidhe");
    expect(waiting).not.toContain("Pyet klientin");
    expect(waiting).not.toContain("Prano të sigurtat");
    const answered = render(one({ question: { ...question, answer: "Qiraja", answered_at: "2026-11-04T09:00:00Z" } }));
    expect(answered).toContain("Përgjigjja: Qiraja");
    expect(answered).toContain("Pyet klientin");
    expect(answered).not.toContain("Pret përgjigje");
  });

  it("has no Pyet klientin when nobody else could answer, or for the owner (#355)", () => {
    expect(render(matching(), true, "sq", false)).not.toContain("Pyet klientin");
    expect(render(matching(), false)).not.toContain("Pyet klientin");
  });

  it("keeps the result of Prano të sigurtat after the last safe line is linked", () => {
    const accept = (count: number, message: { text: string; bad: boolean } | null) => renderToStaticMarkup(
      <I18nProvider initialLang="sq"><AcceptSafeView {...{ count, message, pending: false, click: () => {} }} /></I18nProvider>);
    const done = accept(0, { text: "U lidhën: 1.", bad: false });
    expect(done).toContain('role="status"');
    expect(done).toContain("U lidhën: 1.");
    expect(done).not.toContain("<button");
    expect(accept(1, null)).toContain("Prano të sigurtat (1)");
    // Neither a button nor a message: no element, so no empty gap.
    expect(accept(0, null)).toBe("");

    // React keeps the message only while the component stays at the same place in the tree.
    const place = (node: ReactNode, at = ""): string | null => {
      if (!isValidElement<{ children?: ReactNode }>(node)) return null;
      if (node.type === AcceptSafeButton) return at;
      return Children.toArray(node.props.children).map((child) => place(child, `${at}/${isValidElement(child) ? child.key : ""}`))
        .find((found) => found !== null) ?? null;
    };
    const at = (open: MatchLine[]) => place(BankMatchingView({ matching: matching({ open }), companyId: "c1", canMatch: true, canAsk: false, t: (key) => key }));
    expect(at([line()])).not.toBeNull();
    expect(at([])).toBe(at([line()]));
  });
});
