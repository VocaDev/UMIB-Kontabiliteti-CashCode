import { getOwnerHashedEntry } from "../../modules/audit/owner-queries";
import { getVerification } from "../../modules/audit/queries";
import { checkedCount, runTime } from "../books/chain-check";
import { LastCheck } from "../books/last-check";
import { CompanyPage } from "../business/data-page";
import { formatDate } from "../business/i18n";
import { PageHeader, Section, StatCell, Tiles } from "../business/parts";
import { VerifyNowButton } from "./verify-now";
import { ListCell, ListRow, ListTable } from "../ui/ListTable";
import { StatusTag } from "../ui/StatusTag";

export function OwnerVerificationScreen({ entry }: { entry?: string } = {}) {
  return <CompanyPage titleKey="nav.verification" render={async (context, { lang, t }) => {
    const { chain, result } = await getVerification(context);
    const selected = chain.find(({ seq }) => seq === entry);
    const payload = selected ? await getOwnerHashedEntry(context, selected.seq) : null;
    const badSequence = result.status === "broken" ? BigInt(result.seq) : null;
    const checked = checkedCount(chain, result);
    return <>
      <PageHeader title={t("nav.verification")} lede={t("books.verify.lede")}>
        <VerifyNowButton />
      </PageHeader>
      <Tiles>
        <StatCell label={t("books.verify.entries")}>{chain.length}</StatCell>
        <StatCell label={t("books.verify.head")}><span className="font-mono text-sm">{chain.at(-1)?.hash ?? "–"}</span></StatCell>
      </Tiles>
      <LastCheck run={runTime(lang)} checked={checked} result={result} />
      <Section title={t("books.verify.chain")} count={chain.length}>
        {chain.length > 0 && <>
          <label className="mb-3 block text-[13px] text-ink-2">
            <span>{t("ceo.verify.progress", { checked, total: chain.length })}</span>
            <progress value={checked} max={chain.length} aria-valuetext={t("ceo.verify.progress", { checked, total: chain.length })}
              className="mt-1.5 block h-1.5 w-full appearance-none overflow-hidden rounded-full bg-soft [&::-moz-progress-bar]:bg-ok [&::-webkit-progress-bar]:bg-soft [&::-webkit-progress-value]:bg-ok" />
          </label>
          <ListTable columns="8.5rem 7rem minmax(0,1fr) 14rem" heads={[t("reports.ledger.number"), t("export.date"), t("ceo.invoices.status"), ""]}>
            {chain.map((entry) => {
              const seq = BigInt(entry.seq);
              const valid = result.status === "valid" || (badSequence !== null && seq < badSequence);
              const broken = badSequence !== null && seq >= badSequence;
              const label = valid ? "valid" : !broken ? "unchecked" : seq === badSequence ? "broken" : "afterBreak";
              const current = entry.seq === selected?.seq;
              const anchor = `verification-entry-${entry.seq}`;
              return <ListRow key={entry.seq}>
                <ListCell className="order-none! font-medium text-ink!">{entry.entry_no}</ListCell>
                <ListCell className="order-none!">{formatDate(entry.entry_date)}</ListCell>
                <ListCell className="order-none! max-sm:ml-auto"><StatusTag tone={broken ? "bad" : valid ? "ok" : "info"}>
                  {t(`ceo.verify.${label}`)}
                </StatusTag></ListCell>
                <ListCell kind="link" className="ml-0!"><a href={`/verification?entry=${entry.seq}#${anchor}`} aria-current={current ? "true" : undefined}
                  className="text-link underline">{t("ceo.verify.details")}</a></ListCell>
                {current && <ListCell kind="full"><div id={anchor} className="my-1 scroll-mt-20 rounded-(--r) bg-soft p-3 text-sm text-ink-2">
                  <dl className="grid min-w-0 gap-2">
                    <div><dt>{t("ceo.verify.hash")}</dt><dd className="font-mono text-xs break-all">{entry.hash}</dd></div>
                    <div><dt>{t("ceo.verify.previous")}</dt><dd className="font-mono text-xs break-all">{entry.prev_hash}</dd></div>
                    {payload && <div><dt>{t("books.verify.data")}</dt>
                      <dd><pre className="font-mono text-xs whitespace-pre-wrap break-all">{payload}</pre></dd>
                    </div>}
                  </dl>
                </div></ListCell>}
              </ListRow>;
            })}
          </ListTable>
        </>}
      </Section>
      <Section title={t("ceo.verify.how.title")}><p className="text-sm text-ink-2">{t("ceo.verify.how.text")}</p></Section>
    </>;
  }} />;
}
