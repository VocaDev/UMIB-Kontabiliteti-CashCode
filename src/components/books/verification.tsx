import type { ReactNode } from "react";
import { CompanyPage } from "@/components/business/data-page";
import { formatDate, type serverT } from "@/components/business/i18n";
import { PageHeader, Section } from "@/components/business/parts";
import { getVerification } from "@/modules/audit";
import { VerifyNowButton } from "../ceo/verify-now";
import { LastCheck } from "./last-check";
import { checkedCount, runTime } from "./chain-check";

const short = (hash: string) => `${hash.slice(0, 10)}…${hash.slice(-10)}`;

export function VerificationScreen() {
  return <CompanyPage titleKey="nav.verification" render={async (context, { lang, t }) => {
    const { chain, result } = await getVerification(context);
    return <VerificationView chain={chain} t={t}
      check={<LastCheck run={runTime(lang)} checked={checkedCount(chain, result)} result={result} />} />;
  }} />;
}

type VerificationData = Awaited<ReturnType<typeof getVerification>>;

function VerificationView({ chain, check, t }: Pick<Awaited<ReturnType<typeof serverT>>, "t"> & {
  chain: VerificationData["chain"]; check: ReactNode;
}) {
    const head = chain.at(-1)?.hash;
    return (
      <>
        <PageHeader title={t("nav.verification")} lede={t("books.verify.lede")}>
          <VerifyNowButton />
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
        {check}
        {chain.length > 0 && <Section title={t("books.verify.chain")} count={chain.length}>
          <ol className="divide-y divide-rule rounded-(--r-lg) border border-rule">
            {chain.map((link) => (
              <li key={link.seq} className="min-w-0 p-4">
                <span className="block font-medium">{link.seq}. {link.entry_no} · {formatDate(link.entry_date)}</span>
                <span className="block font-mono text-xs break-all">{short(link.hash)}</span>
                <span className="block text-xs text-ink-2">{t("books.verify.prev", { hash: short(link.prev_hash) })}</span>
              </li>
            ))}
          </ol>
        </Section>}
      </>
  );
}
