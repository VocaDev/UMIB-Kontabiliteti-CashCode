// Bank matching (#179), for one company: statement, books and the difference, each open line with its
// text (F11) and what the rules suggest, "Lidhe" on a suggestion and "Prano të sigurtat". Built once for a
// company id ("Pyet klientin" too, #355): Banka uses it for the own business, Banka dhe arka and Pajtimi bankar for
// the accountant's open client (#237). A line that no suggestion fits is picked by hand or written to an account.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import type { ReactNode } from "react";
import { formatMoney, fromCents } from "../../lib/money";
import { safeSuggestion, type BankMatching, type MatchLine } from "../../modules/bank/matching";
import { acceptSafeMatches, askClient, confirmMatch, postLineToAccount } from "../../modules/bank/matching-actions";
import type { MatchTargets } from "../../modules/bank/target-choice";
import { formatDate } from "../ui/postingDate";
import { StatusTag } from "../ui/StatusTag";
import { LineActions, MatchTargetsProvider } from "./bank-line-actions";
import { AcceptSafeButton, LinkButton, QuestionForm } from "./bank-matching-client";
import type { T } from "./i18n";
import { Disclosure, Eur, List, Note, Row, Section, Tile, Tiles } from "./parts";

export function LineText({ line, t }: { line: MatchLine; t: T }) {
  const { question } = line;
  const extra = [line.counterparty, line.reference].filter(Boolean).join(" · ");
  return (
    <>
      <span className="block font-medium">{formatDate(line.bookingDate)}</span>
      {line.description && <span className="block text-sm wrap-anywhere">{line.description}</span>}
      {extra && <span className="block text-sm wrap-anywhere text-ink-2">{extra}</span>}
      {question && (question.answer || line.waiting) && (
        <span className="mt-1 block text-sm wrap-anywhere">{t("bank.question.asked")} {question.question}</span>
      )}
      {question?.answer && (
        <span className="block text-sm font-medium wrap-anywhere">{t("bank.question.answered")} {question.answer}</span>
      )}
    </>
  );
}

function OpenLine({ line, companyId, bankAccount, canMatch, canAsk, t }: {
  line: MatchLine; companyId: string; bankAccount: string; canMatch: boolean; canAsk: boolean; t: T;
}) {
  const safe = safeSuggestion(line);
  return (
    <Row aside={<Eur value={line.amount} />}>
      <LineText line={line} t={t} />
      <span className="mt-1 block">
        {line.waiting ? <StatusTag tone="warn">{t("bank.question.waiting")}</StatusTag>
          : safe ? <StatusTag tone="ok">{t("bank.match.safe")}</StatusTag>
          : line.suggestions.length ? <StatusTag tone="warn">{t("bank.match.decide")}</StatusTag>
            : <StatusTag tone="neutral">{t("bank.match.noTrace")}</StatusTag>}
      </span>
      {line.suggestions.length > 0 && (
        <ul className="mt-2 flex flex-col gap-2">
          {line.suggestions.map((suggestion) => {
            const target = [suggestion.documentNo, suggestion.partnerName].filter(Boolean).join(" · ");
            return (
              <li key={suggestion.invoiceId ?? suggestion.entryId} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm wrap-anywhere">
                  {t(suggestion.kind === "entry" ? "bank.match.entry" : "bank.match.invoice", { target })}
                </span>
                {canMatch && <LinkButton companyId={companyId} lineId={line.id} invoiceId={suggestion.invoiceId}
                  entryId={suggestion.entryId} label={t("bank.match.linkTo", { target: suggestion.documentNo })}
                  primary={safe !== null} confirm={confirmMatch} />}
              </li>
            );
          })}
        </ul>
      )}
      {canMatch && <LineActions companyId={companyId} lineId={line.id} bankAccount={bankAccount}
        line={{ bookingDate: line.bookingDate, amount: fromCents(line.amount) }} confirm={confirmMatch} post={postLineToAccount} />}
      {canMatch && canAsk && !line.waiting && (
        <Disclosure label={t("bank.question.ask")}>
          <QuestionForm companyId={companyId} lineId={line.id} kind="ask" send={askClient} />
        </Disclosure>
      )}
    </Row>
  );
}

/** The statement, the books and the difference, with the equation under them. */
export function BankBalances({ matching, t, children }: { matching: BankMatching; t: T; children?: ReactNode }) {
  const { open, statementBalance, booksBalance, unreconciled } = matching;
  const difference = statementBalance === null ? null : statementBalance - booksBalance;
  return (
    <>
      <Tiles>
        <Tile label={t("business.bank.atBank")} value={statementBalance} />
        <Tile label={t("business.bank.inBooks")} value={booksBalance} />
        <Tile label={t("bank.match.difference")} value={difference} sub={t("business.bank.lines", { count: open.length })} />
        {children}
      </Tiles>
      {statementBalance === null ? <Note>{t("bank.match.noStatement")}</Note> : (
        <Note tone={difference ? "warn" : "info"}>
          {t("business.bank.equation", { books: formatMoney(booksBalance), open: formatMoney(unreconciled), bank: formatMoney(statementBalance) })}
          {difference !== null && difference !== unreconciled && <> {t("bank.match.unexplained", { amount: formatMoney(difference - unreconciled) })}</>}
        </Note>
      )}
    </>
  );
}

export function BankMatchingView({ matching, targets, companyId, canMatch, canAsk, t }: {
  matching: BankMatching; companyId: string;
  /** What a line can be matched with by hand (getMatchTargets). */
  targets: MatchTargets;
  /** Admin and accountant; the owner sees the same lines without the buttons. */
  canMatch: boolean;
  /** Someone else in the company could answer a question (canAskClient). */
  canAsk: boolean; t: T;
}) {
  const { open, matched } = matching;
  const bankAccount = new Map(matching.accounts.map((account) => [account.id, account.accountId]));
  const safeCount = open.filter((line) => safeSuggestion(line)).length;
  return (
    <>
      <BankBalances matching={matching} t={t} />
      <Section title={t("data.bankUnmatched")} count={open.length}>
        {canMatch && <AcceptSafeButton companyId={companyId} count={safeCount} accept={acceptSafeMatches} />}
        {open.length ? (
          <MatchTargetsProvider targets={targets}>
            <List>{open.map((line) => <OpenLine key={line.id} line={line} bankAccount={bankAccount.get(line.bankAccountId) ?? ""}
              {...{ companyId, canMatch, canAsk, t }} />)}</List>
          </MatchTargetsProvider>
        ) : <p className="text-ink-2">{t("business.bank.none")}</p>}
      </Section>
      <Section title={t("business.bank.matched")} count={matched.length}>
        {matched.length ? (
          <List>{matched.map((line) => (
            <Row key={line.id} aside={<Eur value={line.amount} />}>
              <LineText line={line} t={t} />
              {line.matchedWith && <span className="block text-sm wrap-anywhere text-ink-2">{t("business.bank.matchedWith", { target: line.matchedWith })}</span>}
            </Row>
          ))}</List>
        ) : <p className="text-ink-2">{t("business.bank.none")}</p>}
      </Section>
    </>
  );
}
