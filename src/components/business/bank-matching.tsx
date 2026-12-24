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
import { ListCell, ListRow, ListTable } from "../ui/ListTable";
import { StatusTag } from "../ui/StatusTag";
import { LineActions, MatchTargetsProvider } from "./bank-line-actions";
import { AcceptSafeButton, LinkButton, QuestionForm } from "./bank-matching-client";
import type { T } from "./i18n";
import { Disclosure, Eur, Note, Section, Tile, Tiles } from "./parts";

/** The columns of a bank line on every bank page: the date, the text, what it is linked to, the amount. */
export function BankLines({ t, children }: { t: T; children: ReactNode }) {
  return (
    <ListTable columns="6rem minmax(0, 1fr) 15rem 8rem" heads={[
      t("export.date"), t("export.description"), t("ceo.invoices.status"), { label: t("export.statement.amount"), right: true },
    ]}>{children}</ListTable>
  );
}

/** What the statement says about the line, and what the client answered about it. */
function LineText({ line, t }: { line: MatchLine; t: T }) {
  const { question } = line;
  const extra = [line.counterparty, line.reference].filter((text) => text && text !== line.description).join(" · ");
  return (
    <>
      {line.description && <span className="block text-sm text-ink wrap-anywhere">{line.description}</span>}
      {extra && <span className="block text-[13px] wrap-anywhere text-ink-2">{extra}</span>}
      {question && (question.answer || line.waiting) && (
        <span className="mt-1 block text-sm wrap-anywhere">{t("bank.question.asked")} {question.question}</span>
      )}
      {question?.answer && (
        <span className="block text-sm font-medium wrap-anywhere">{t("bank.question.answered")} {question.answer}</span>
      )}
    </>
  );
}

export function BankLine({ line, status, t, children }: { line: MatchLine; status: ReactNode; t: T; children?: ReactNode }) {
  return (
    <ListRow>
      <ListCell kind="main" className="tabular-nums lt:font-normal">{formatDate(line.bookingDate)}</ListCell>
      <ListCell className="basis-full"><LineText line={line} t={t} /></ListCell>
      <ListCell>{status}</ListCell>
      <ListCell kind="amount"><Eur value={line.amount} /></ListCell>
      {children && <ListCell kind="full">{children}</ListCell>}
    </ListRow>
  );
}

function OpenLine({ line, companyId, bankAccount, canMatch, canAsk, t }: {
  line: MatchLine; companyId: string; bankAccount: string; canMatch: boolean; canAsk: boolean; t: T;
}) {
  const safe = safeSuggestion(line);
  return (
    <BankLine line={line} t={t} status={line.waiting ? <StatusTag tone="warn">{t("bank.question.waiting")}</StatusTag>
      : safe ? <StatusTag tone="ok">{t("bank.match.safe")}</StatusTag>
      : line.suggestions.length ? <StatusTag tone="warn">{t("bank.match.decide")}</StatusTag>
        : <StatusTag tone="neutral">{t("bank.match.noTrace")}</StatusTag>}>
      {(line.suggestions.length > 0 || canMatch) && (
        <div className="mt-1.5 flex flex-col gap-2 lt:pl-28">
          {line.suggestions.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {line.suggestions.map((suggestion) => {
                const target = [suggestion.documentNo, suggestion.partnerName].filter(Boolean).join(" · ");
                return (
                  <li key={suggestion.invoiceId ?? suggestion.entryId} className="flex flex-wrap items-center justify-between gap-2 rounded-(--r) bg-soft py-1.5 pr-1.5 pl-3">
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
          {canMatch && <div className="flex flex-wrap items-center gap-x-4 gap-y-2 [&>details]:mt-0 [&>details[open]]:basis-full">
          <LineActions companyId={companyId} lineId={line.id} bankAccount={bankAccount}
            line={{ bookingDate: line.bookingDate, amount: fromCents(line.amount), words: [line.description, line.counterparty].filter(Boolean).join(" ") }} confirm={confirmMatch} post={postLineToAccount} />
          {canAsk && !line.waiting && (
            <Disclosure label={t("bank.question.ask")}>
              <QuestionForm companyId={companyId} lineId={line.id} kind="ask" send={askClient} />
            </Disclosure>
          )}
          </div>}
        </div>
      )}
    </BankLine>
  );
}

/** The statement, the books and the difference, with the equation under them. */
export function BankBalances({ matching, t, children }: { matching: BankMatching; t: T; children?: ReactNode }) {
  const { open, statementBalance, booksBalance, unreconciled } = matching;
  const difference = statementBalance === null ? null : statementBalance - booksBalance;
  // What the open lines don't explain, mostly entries in the books that aren't linked to their bank line yet.
  const rest = difference === null ? BigInt(0) : difference - unreconciled;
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
          {t(rest ? "business.bank.equationRest" : "business.bank.equation", { books: formatMoney(booksBalance),
            open: formatMoney(unreconciled), rest: formatMoney(rest), bank: formatMoney(statementBalance) })}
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
            <BankLines t={t}>{open.map((line) => <OpenLine key={line.id} line={line} bankAccount={bankAccount.get(line.bankAccountId) ?? ""}
              {...{ companyId, canMatch, canAsk, t }} />)}</BankLines>
          </MatchTargetsProvider>
        ) : <p className="text-ink-2">{t("business.bank.none")}</p>}
      </Section>
      <Section title={t("business.bank.matched")} count={matched.length}>
        {matched.length ? (
          <BankLines t={t}>{matched.map((line) => <BankLine key={line.id} line={line} t={t}
            status={line.matchedWith && t("business.bank.matchedWith", { target: line.matchedWith })} />)}</BankLines>
        ) : <p className="text-ink-2">{t("business.bank.none")}</p>}
      </Section>
    </>
  );
}
