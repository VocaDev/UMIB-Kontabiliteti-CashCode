import { Children, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BankMatching, MatchLine, Suggestion } from "../../modules/bank/matching";
import type { MatchTargets } from "../../modules/bank/target-choice";
import { I18nProvider } from "../shell/i18n";
import { translate, type Lang } from "../shell/messages";
import { BankBalances, BankMatchingView } from "./bank-matching";
import { AcceptSafeButton, AcceptSafeView } from "./bank-matching-client";
import { MatchTargetsProvider, PickForm, WriteForm } from "./bank-line-actions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
// The buttons call the server actions; they are not needed to draw the screen.
vi.mock("../../modules/bank/matching-actions", () => ({ confirmMatch: vi.fn(), acceptSafeMatches: vi.fn(), askClient: vi.fn(), postLineToAccount: vi.fn() }));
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
  description: "Pagesë fature SH-2026-0001", reconciled: false, matchedWith: null, waiting: false, question: null, suggestions: [suggestion()], ...over,
});
const matching = (over: Partial<BankMatching> = {}): BankMatching => ({
  accounts: [{ id: "b1", bankName: "ProCredit", accountId: "a-bank" }], statementBalance: cents(31800), booksBalance: cents(20000), unreconciled: cents(11800),
  open: [
    line(),
    line({ id: "l2", description: null, reference: null, suggestions: [suggestion({ invoiceId: "inv2", documentNo: "SH-2026-0002", grp: "decide" })] }),
    line({ id: "l3", description: "Kafe", suggestions: [] }),
  ],
  matched: [], ...over,
});
const targets: MatchTargets = {
  open: [
    { kind: "sales", id: "s1", label: "SH-2026-0009 · Liria", date: "2026-11-01", amountOpen: "150.00" },
    { kind: "purchase", id: "p1", label: "F-12 · Drini", date: "2026-10-01", amountOpen: "90.00" },
    { kind: "purchase", id: "p2", label: "K-777 · KESCO", date: "2026-09-01", amountOpen: "59.00" },
    { kind: "bill", id: "e1", label: "Uji U-9", date: "2026-10-05", amountOpen: "59.00" },
    { kind: "bill", id: "e2", label: "Uji U-10", date: "2026-10-05", amountOpen: "70.00" },
    { kind: "purchase", id: "p3", label: "Later", date: "2026-11-03", amountOpen: "59.00" },
  ],
  accounts: [
    { id: "a-bank", code: "2610", name: "Banka", type: "asset" }, { id: "a-cash", code: "2650", name: "Arka", type: "asset" },
    { id: "a-in", code: "7010", name: "Shitjet", type: "revenue" }, { id: "a-out", code: "6810", name: "Shpenzime bankare", type: "expense" },
  ],
};
const render = (data: BankMatching, canMatch = true, lang: Lang = "sq", canAsk = true) =>
  renderToStaticMarkup(
    <I18nProvider initialLang={lang}>
      <BankMatchingView matching={data} targets={targets} companyId="c1" canMatch={canMatch} canAsk={canAsk} t={(key, vars) => translate(lang, key, vars)} />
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

  it("gives every open line a way on: pick an invoice, or write it as an expense or as income (#237)", () => {
    const text = render(matching({ open: [line({ suggestions: [], amount: cents(-5900) }), line({ id: "l2" })] }));
    expect(text.match(/Zgjidh një faturë/g)).toHaveLength(2);
    expect(text).toContain("Shkruaje si shpenzim");
    expect(text).toContain("Shkruaje si të ardhur");
    expect(render(matching(), false)).not.toMatch(/Zgjidh një faturë|Shkruaje si/);
  });

  it("offers only what the line can pay, and the bank's own account is never the other side (#237)", () => {
    const form = (Form: typeof PickForm, amount: string) => renderToStaticMarkup(<I18nProvider initialLang="sq">
      <MatchTargetsProvider targets={targets}><Form companyId="c1" lineId="l1" bankAccount="a-bank"
        line={{ bookingDate: "2026-11-02", amount }} confirm={vi.fn()} post={vi.fn()} /></MatchTargetsProvider></I18nProvider>);
    const values = (html: string) => [...html.matchAll(/<option value="([^"]+)"/g)].map((match) => match[1]);
    // The exact amounts first, then more than the line; a bill without an invoice row only at its exact amount.
    expect(values(form(PickForm, "-59.00"))).toEqual(["e1", "p2", "p1"]);
    expect(values(form(PickForm, "118.00"))).toEqual(["s1"]);
    expect(form(PickForm, "500.00")).toContain("Nuk ka faturë të hapur");
    expect(values(form(WriteForm, "-59.00"))).toEqual(["a-out", "a-cash", "a-in"]);
    expect(values(form(WriteForm, "59.00"))).toEqual(["a-in", "a-cash", "a-out"]);
  });

  it("says what a matched line is linked with, and shows a bill without an invoice row as an invoice (#237)", () => {
    expect(render(matching({ matched: [line({ reconciled: true, matchedWith: "SH-2026-0001", suggestions: [] })] }))).toContain("U lidh me SH-2026-0001");
    expect(render(matching({ open: [line({ suggestions: [suggestion({ kind: "bill", invoiceId: null, entryId: "e1", documentNo: "K-777" })] })] })))
      .toContain("Fatura K-777 · Liria Retailers");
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
    const at = (open: MatchLine[]) => place(BankMatchingView({ matching: matching({ open }), targets, companyId: "c1", canMatch: true, canAsk: false, t: (key) => key }));
    expect(at([line()])).not.toBeNull();
    expect(at([])).toBe(at([line()]));
  });
});

describe("the sum under the balances", () => {
  const text = (over: Partial<BankMatching>) => renderToStaticMarkup(
    <BankBalances matching={matching(over)} t={(key, values) => translate("sq", key, values)} />).replace(/<[^>]+>/g, "").replace(/[\u00a0\u202f]/g, " ");
  it("adds up when an entry in the books isn't linked to its bank line yet", () => {
    // 4 700.00 in the books and 287.50 open don't make 5 287.50: the other 300.00 is a rent posted by hand.
    expect(text({ booksBalance: cents(470000), unreconciled: cents(28750), statementBalance: cents(528750) }))
      .toMatch(/4 700,00 € \+ lëvizje ende të palidhura 287,50 € \+ ndryshim tjetër 300,00 € = banka 5 287,50 €/);
  });
  it("stays short when the open lines explain it all", () => {
    expect(text({})).toMatch(/Librat 200,00 € \+ pa shpjegim 118,00 € = banka 318,00 €/);
  });
});
