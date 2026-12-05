import { getOwnerHashedEntry } from "../../modules/audit/owner-queries";
import { getVerification } from "../../modules/audit/queries";
import { CompanyPage } from "../business/data-page";
import { formatDate } from "../business/i18n";
import { Note, PageHeader, Section } from "../business/parts";
import { Button } from "../ui/Button";
import { StatusTag } from "../ui/StatusTag";

export function OwnerVerificationScreen({ entry }: { entry?: string } = {}) {
  return <CompanyPage titleKey="nav.verification" render={async (context, { lang, t }) => {
    const { chain, result } = await getVerification(context);
    const selected = chain.find(({ seq }) => seq === entry);
    const payload = selected ? await getOwnerHashedEntry(context, selected.seq) : null;
    const badSequence = result.status === "broken" ? BigInt(result.seq) : null;
    const checked = result.status === "valid" ? chain.length : badSequence === null ? 0
      : chain.filter(({ seq }) => BigInt(seq) <= badSequence).length;
    const time = new Intl.DateTimeFormat(lang, {
      timeZone: "Europe/Belgrade", dateStyle: "medium", timeStyle: "short",
    });
    return <>
      <PageHeader title={t("nav.verification")} lede={t("books.verify.lede")}>
        <form action="/verification" method="get">
          {selected && <input type="hidden" name="entry" value={selected.seq} />}
          <Button type="submit" variant="primary">{t("books.verify.now")}</Button>
        </form>
      </PageHeader>
      <dl className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-(--r-lg) border border-rule p-4">
          <dt className="text-sm text-ink-2">{t("books.verify.entries")}</dt>
          <dd className="text-lg font-medium">{chain.length}</dd>
        </div>
        <div className="min-w-0 rounded-(--r-lg) border border-rule p-4">
          <dt className="text-sm text-ink-2">{t("books.verify.head")}</dt>
          <dd className="font-mono text-sm break-all">{chain.at(-1)?.hash ?? "–"}</dd>
        </div>
        {result.status !== "error" && <div className="rounded-(--r-lg) border border-rule p-4">
          <dt className="text-sm text-ink-2">{t("ceo.verify.checkedAt")}</dt>
          <dd className="text-sm font-medium">{time.format(new Date())}</dd>
        </div>}
      </dl>
      {result.status === "error" ? <p role="alert" className="mt-4 text-bad">{t("data.verifyError")}</p>
        : result.status === "broken" ? <Note tone="warn">{t("data.verifyBroken", { seq: result.seq })}</Note>
          : <Note>{t(result.status === "valid" ? "data.verifyValid" : "data.verifyEmpty")}</Note>}
      <Section title={t("books.verify.chain")} count={chain.length}>
        {chain.length > 0 && <>
          <label className="mb-4 block text-sm text-ink-2">
            <span>{t("ceo.verify.progress", { checked, total: chain.length })}</span>
            <progress value={checked} max={chain.length} aria-valuetext={t("ceo.verify.progress", { checked, total: chain.length })}
              className="block w-full accent-link" />
          </label>
          <ol className="divide-y divide-rule rounded-(--r-lg) border border-rule">
            {chain.map((entry) => {
              const seq = BigInt(entry.seq);
              const valid = result.status === "valid" || (badSequence !== null && seq < badSequence);
              const broken = badSequence !== null && seq >= badSequence;
              const label = valid ? "valid" : !broken ? "unchecked" : seq === badSequence ? "broken" : "afterBreak";
              const current = entry.seq === selected?.seq;
              const anchor = `verification-entry-${entry.seq}`;
              return <li key={entry.seq} className="min-w-0 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium wrap-anywhere">{entry.entry_no} · {formatDate(entry.entry_date)}</p>
                  <StatusTag tone={broken ? "bad" : valid ? "ok" : "info"}>
                    {t(`ceo.verify.${label}`)}
                  </StatusTag>
                </div>
                <a href={`/verification?entry=${entry.seq}#${anchor}`} aria-current={current ? "true" : undefined}
                  className="mt-2 inline-block text-sm font-medium text-link underline">{t("ceo.verify.details")}</a>
                {current && <div id={anchor} className="mt-2 rounded-(--r) bg-info-bg p-3 text-sm text-ink-2">
                  <dl className="grid min-w-0 gap-2">
                    <div><dt>{t("ceo.verify.hash")}</dt><dd className="font-mono text-xs break-all">{entry.hash}</dd></div>
                    <div><dt>{t("ceo.verify.previous")}</dt><dd className="font-mono text-xs break-all">{entry.prev_hash}</dd></div>
                    {payload && <div><dt>{t("books.verify.data")}</dt>
                      <dd><pre className="font-mono text-xs whitespace-pre-wrap break-all">{payload}</pre></dd>
                    </div>}
                  </dl>
                </div>}
              </li>;
            })}
          </ol>
        </>}
      </Section>
      <Section title={t("ceo.verify.how.title")}><p className="text-sm text-ink-2">{t("ceo.verify.how.text")}</p></Section>
    </>;
  }} />;
}
