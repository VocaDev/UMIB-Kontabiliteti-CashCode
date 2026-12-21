import type { ReactNode } from "react";
import { CompanyPage } from "@/components/business/data-page";
import { formatDate, type serverT } from "@/components/business/i18n";
import { PageHeader, Section, StatCell, Tiles } from "@/components/business/parts";
import { ListCell, ListRow, ListTable } from "../ui/ListTable";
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
        <Tiles>
          <StatCell label={t("books.verify.entries")}>{chain.length}</StatCell>
          <StatCell label={t("books.verify.head")}><span className="font-mono text-sm font-normal break-all">{head ?? "–"}</span></StatCell>
        </Tiles>
        {check}
        {chain.length > 0 && <Section title={t("books.verify.chain")} count={chain.length}>
          <ListTable columns="3rem 8.5rem 7rem minmax(0,1fr) minmax(0,1fr)"
            heads={["#", t("reports.ledger.number"), t("export.date"), t("ceo.verify.hash"), t("ceo.verify.previous")]}>
            {chain.map((link) => (
              <ListRow key={link.seq}>
                <ListCell className="order-none!">{link.seq}.</ListCell>
                <ListCell className="order-none! font-medium text-ink!">{link.entry_no}</ListCell>
                <ListCell className="order-none!">{formatDate(link.entry_date)}</ListCell>
                <ListCell label={t("ceo.verify.hash")} className="basis-full"><code className="font-mono text-xs">{short(link.hash)}</code></ListCell>
                <ListCell label={t("ceo.verify.previous")} className="basis-full"><code className="font-mono text-xs">{short(link.prev_hash)}</code></ListCell>
              </ListRow>
            ))}
          </ListTable>
        </Section>}
      </>
  );
}
