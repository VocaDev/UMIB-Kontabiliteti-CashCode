// Verifikimi i librave: the hash chain over the posted entries (notes/architecture.md, section 7).
import { formatDate, serverT } from "@/components/business/i18n";
import { Disclosure, Note, PageHeader, Section } from "@/components/business/parts";
import { Button } from "@/components/ui";
import { DEMO_COMPANY_ID, getHashChain } from "@/lib/demo";
import { getChain } from "@/modules/ledger";
import { VerifyButton } from "./verify-button";

const short = (hash: string) => `${hash.slice(0, 10)}…${hash.slice(-10)}`;

// real is the id of the company in the database (#117): then the stored hashes are shown and "Verify now" asks the database.
export async function VerificationScreen({ companyId = DEMO_COMPANY_ID, real }: { companyId?: string; real?: string }) {
  const { t } = await serverT();
  const chain = real ? await getChain(real) : await getHashChain(companyId);
  const head = chain.at(-1)?.hash;

  return (
    <>
      <PageHeader title={t("nav.verification")} lede={t(real ? "ledger.verify.lede" : "books.verify.lede")}>
        {real ? (
          <VerifyButton companyId={real} count={chain.length} />
        ) : (
          <Button variant="primary" disabledReason={t("books.verify.reason")}>
            {t("books.verify.now")}
          </Button>
        )}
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
      <Note>{t(real ? "ledger.verify.real" : "books.verify.demo")}</Note>

      <Section title={t("books.verify.chain")} count={chain.length}>
        <ol className="divide-y divide-rule rounded-(--r-lg) border border-rule">
          {chain.map((link) => (
            <li key={link.seq} className="min-w-0 p-4">
              <span className="block font-medium">
                {link.seq}. {link.entryNo} · {formatDate(link.entryDate)}
              </span>
              <span className="block font-mono text-xs break-all">{short(link.hash)}</span>
              <span className="block text-xs text-ink-2">{t("books.verify.prev", { hash: short(link.prevHash) })}</span>
              {link.text && (
                <Disclosure label={t("books.verify.data")}>
                  <pre className="font-mono text-xs break-all whitespace-pre-wrap">{link.text}</pre>
                </Disclosure>
              )}
            </li>
          ))}
        </ol>
      </Section>
    </>
  );
}
