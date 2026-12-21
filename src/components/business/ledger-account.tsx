"use client";

// One account of Libri i madh (#353): its totals, and its lines when it is unfolded. The lines come from the
// server a part at a time, already with the balance after each, so nothing is calculated here.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useState, useTransition } from "react";
import { loadLedgerLines, type LedgerFigures, type LedgerLine } from "../../modules/reports/ledger-actions";
import { useT } from "../shell/i18n";
import type { MessageKey } from "../shell/messages";
import { Button } from "../ui/Button";
import { Money } from "../ui/Money";
import { formatDate } from "../ui/postingDate";

/** Where an entry number goes: Regjistrimet, or for the CEO, who has no journal, the entry in Verifikimi i librave. */
export type EntryLinks = "journal" | "verification";
const entryHref = (links: EntryLinks, { entryId, seq }: LedgerLine) =>
  links === "journal" ? `/journal#entry-${entryId}` : `/verification?entry=${seq}#verification-entry-${seq}`;

const FIGURES = [["opening", "reports.ledger.opening"], ["debit", "books.debit"], ["credit", "books.credit"],
  ["closing", "reports.ledger.closing"]] as const;
const ERRORS: Record<"signedOut" | "changed" | "failed", MessageKey> = {
  signedOut: "data.signedOut", changed: "ceo.reports.updated", failed: "reports.ledger.failed",
};
/** The side a line isn't on is shown as "–", as in Regjistrimet. */
const side = (value: string) => (value === "0.00" ? null : value);

export function LedgerAccount({ companyId, period, accountId, name, figures, entryLinks, columns }: {
  companyId: string; period: string; accountId: string; name: string; figures: LedgerFigures; entryLinks: EntryLinks; columns: string;
}) {
  const t = useT();
  const [part, setPart] = useState<{ lines: LedgerLine[]; total: number } | null>(null);
  const [error, setError] = useState<keyof typeof ERRORS | null>(null);
  const [pending, start] = useTransition();
  const lines = part?.lines ?? [];

  function load() {
    if (pending) return;
    setError(null);
    start(async () => {
      const result = await loadLedgerLines({ companyId, period, accountId, offset: lines.length, shown: figures })
        .catch(() => ({ ok: false as const, code: "failed" as const }));
      if (result.ok) setPart({ lines: [...lines, ...result.lines], total: result.total });
      else setError(result.code);
    });
  }

  return (
    <li>
      <details className="group" onToggle={(event) => { if (event.currentTarget.open && !part) load(); }}>
        <summary className={`grid cursor-pointer list-none grid-cols-3 gap-x-3 gap-y-2 sm:grid-cols-4 px-4 py-3 text-sm hover:bg-hover focus-visible:-outline-offset-2 group-open:bg-soft [&::-webkit-details-marker]:hidden ${columns}`}>
          <span className="col-span-full flex min-w-0 items-start gap-2 font-medium wrap-anywhere xl:col-span-1">
            <svg aria-hidden viewBox="0 0 16 16" className="mt-0.5 h-4 w-4 shrink-0 text-ink-3 transition-transform group-open:rotate-90 motion-reduce:transition-none">
              <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {name}
          </span>
          {FIGURES.map(([figure, label]) => (
            // On a phone: the closing balance on a row of its own under the other three.
            <span key={figure} className={figure === "closing" ? "font-medium max-sm:col-span-full max-sm:flex max-sm:justify-between xl:text-right" : "xl:text-right"}>
              <span className="block text-[13px] font-normal text-ink-3 xl:sr-only">{t(label)} </span>
              <Money value={figures[figure]} />
            </span>
          ))}
        </summary>

        <div className="border-t border-rule px-4 pb-4 pt-1">
          {lines.length > 0 && <LinesTable {...{ name, lines, figures, entryLinks }} complete={lines.length === part?.total} />}
          <p role="status" className={`text-sm text-ink-2 ${pending || (part && lines.length < part.total) ? "mt-3" : "sr-only"}`}>
            {pending ? t("reports.ledger.loading") : part ? t("reports.ledger.shown", { shown: lines.length, total: part.total }) : ""}
          </p>
          {error && <p role="alert" className="mt-3 text-sm text-bad">{t(ERRORS[error])}</p>}
          {!pending && (error === "failed" ? <Button className="mt-3" onClick={load}>{t("state.error.retry")}</Button>
            : !error && part && lines.length < part.total && <Button className="mt-3" onClick={load}>{t("reports.ledger.more")}</Button>)}
        </div>
      </details>
    </li>
  );
}

// A table on a wide screen; on a phone each row is a small block, so the page never scrolls sideways.
const ROW = "grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 border-b border-rule py-2.5 xl:table-row";
const CELL = "xl:table-cell xl:py-2 xl:align-top";
const NUMBER = `${CELL} text-right tabular-nums xl:pl-3`;

export function LinesTable({ name, lines, figures, entryLinks, complete }: {
  name: string; lines: LedgerLine[]; figures: LedgerFigures; entryLinks: EntryLinks; complete: boolean;
}) {
  const t = useT();
  const small = (label: string) => <span aria-hidden className="mr-2 text-[13px] font-normal text-ink-3 xl:hidden">{label}</span>;
  const heads = [[t("export.date"), "w-24"], [t("reports.ledger.number"), "w-32"], [t("export.description"), ""], [t("export.partner"), "w-1/6"]];
  const amounts = [t("books.debit"), t("books.credit"), t("books.coa.balance")];
  return (
    <table role="table" aria-label={name} className="block w-full text-sm xl:table">
      <thead role="rowgroup" className="text-[13px] text-ink-3 max-xl:sr-only">
        <tr role="row" className="border-b border-rule text-left">
          {heads.map(([head, width]) => <th key={head} role="columnheader" scope="col" className={`py-2 pr-3 font-normal ${width}`}>{head}</th>)}
          {amounts.map((head) => <th key={head} role="columnheader" scope="col" className="w-37 py-2 pl-3 text-right font-normal">{head}</th>)}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block xl:table-row-group">
        <tr role="row" className={ROW}>
          <th role="rowheader" scope="row" colSpan={6} className={`${CELL} text-left font-normal text-ink-2`}>{t("reports.ledger.opening")}</th>
          <td role="cell" className={NUMBER}><Money value={figures.opening} /></td>
        </tr>
        {lines.map((line) => (
          <tr key={line.id} role="row" className={ROW}>
            <td role="cell" className={`${CELL} col-start-1 row-start-2 whitespace-nowrap text-ink-2 tabular-nums xl:pr-3`}>{formatDate(line.date)}</td>
            <td role="cell" className={`${CELL} col-start-2 row-start-2 whitespace-nowrap text-right xl:pr-3 xl:text-left`}>
              {/* A plain link: the page has one per line, and a Link would fetch each of them in advance. */}
              <a href={entryHref(entryLinks, line)} className="text-link underline">{line.entryNo}</a>
            </td>
            <td role="cell" className={`${CELL} col-start-1 row-start-1 min-w-0 wrap-anywhere xl:pr-3`}>{line.description}</td>
            <td role="cell" className={`${CELL} col-start-1 row-start-3 min-w-0 text-ink-2 wrap-anywhere xl:pr-3 ${line.partner ? "" : "max-xl:hidden"}`}>{line.partner ?? "–"}</td>
            <td role="cell" className={`${NUMBER} col-start-2 row-start-3 ${side(line.debit) ? "" : "max-xl:hidden"}`}>{small(amounts[0])}<Money value={side(line.debit)} /></td>
            <td role="cell" className={`${NUMBER} col-start-2 row-start-3 ${side(line.credit) ? "" : "max-xl:hidden"}`}>{small(amounts[1])}<Money value={side(line.credit)} /></td>
            <td role="cell" className={`${NUMBER} col-start-2 row-start-1 font-medium`}><Money value={line.running} /></td>
          </tr>
        ))}
      </tbody>
      {complete && <tfoot role="rowgroup" className="block font-semibold xl:table-footer-group">
        <tr role="row" className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 py-2.5 xl:table-row">
          <th role="rowheader" scope="row" colSpan={4} className={`${CELL} col-start-1 row-start-1 text-left`}>{t("reports.ledger.closing")}</th>
          <td role="cell" className={`${NUMBER} col-start-2 row-start-2`}>{small(amounts[0])}<Money value={figures.debit} /></td>
          <td role="cell" className={`${NUMBER} col-start-2 row-start-3`}>{small(amounts[1])}<Money value={figures.credit} /></td>
          <td role="cell" className={`${NUMBER} col-start-2 row-start-1`}><Money value={figures.closing} double /></td>
        </tr>
      </tfoot>}
    </table>
  );
}
