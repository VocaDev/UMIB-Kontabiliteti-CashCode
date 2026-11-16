import { CompanyPage } from "@/components/business/data-page";
import { formatDate } from "@/components/business/i18n";
import { Note, PageHeader, Section } from "@/components/business/parts";
import { Button } from "@/components/ui";
import { getVerification } from "@/modules/audit/queries";

const short = (hash: string) => `${hash.slice(0, 10)}…${hash.slice(-10)}`;

export function VerificationScreen() {
  return <CompanyPage titleKey="nav.verification" render={async (context, { t }) => {
    const { chain, result } = await getVerification(context);
    const head = chain.at(-1)?.hash;
    return (
      <>
        <PageHeader title={t("nav.verification")} lede={t("books.verify.lede")}>
          <form action="/verification"><Button type="submit" variant="primary">{t("books.verify.now")}</Button></form>
        </PageHeader>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-(--r-lg) border border-rule p-4">
            <dt className="text-[13px] text-ink-2">{t("books.verify.entries")}</dt>
            <dd className="mt-1 text-xl font-medium">{chain.length}</dd>
          </div>
          <div className="min-w-0 rounded-(--r-lg) border border-rule p-4">
            <dt className="text-[13px] text-ink-2">{t("books.verify.head")}</dt>
            <dd className="mt-1 font-mono text-sm break-all">{head ?? "–"}</dd>
          </div>
        </dl>
        {result.status === "error" ? (
          <p role="alert" className="mt-4 text-bad">{t("data.verifyError")}</p>
        ) : result.status === "broken" ? (
          <Note tone="warn">{t("data.verifyBroken", { seq: result.seq })}</Note>
        ) : (
          chain.length > 0 && <Note>{t("data.verifyValid")}</Note>
        )}
        <Section title={t("books.verify.chain")} count={chain.length}>
          {chain.length > 0 ? <ol className="divide-y divide-rule rounded-(--r-lg) border border-rule">
            {chain.map((link) => (
              <li key={link.seq} className="min-w-0 p-4">
                <span className="block font-medium">{link.seq}. {link.entry_no} · {formatDate(link.entry_date)}</span>
                <span className="block font-mono text-xs break-all">{short(link.hash)}</span>
                <span className="block text-xs text-ink-2">{t("books.verify.prev", { hash: short(link.prev_hash) })}</span>
              </li>
            ))}
          </ol> : <p className="text-ink-2">{t("data.verifyEmpty")}</p>}
        </Section>
      </>
    );
  }} />;
}
