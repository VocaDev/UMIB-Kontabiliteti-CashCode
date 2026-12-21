// Banka dhe arka and Pajtimi bankar for the accountant's open client (#237), from the client's own books: the
// matching, the import and the cash form are the own-business ones (src/components/business/bank*.tsx).
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { openRealClient } from "@/components/books/shared-url";
import { BankButtons } from "@/components/business/bank";
import { BankBalances, BankMatchingView, LineText } from "@/components/business/bank-matching";
import { PeriodPage } from "@/components/business/data-page";
import { serverT } from "@/components/business/i18n";
import { Eur, LinkButton, List, PageHeader, Row, Section, Tile } from "@/components/business/parts";
import type { MessageKey } from "@/components/shell/messages";
import { PlaceholderPage } from "@/components/shell/placeholder-page";
import { readMode } from "@/components/shell/server";
import { StatusTag } from "@/components/ui";
import { getBankView } from "@/modules/bank";
import { getBusinessSession } from "@/modules/tenancy/queries";
import { RealBooksNote } from "./demo-note";

/**
 * A bank page of freelance mode: the open client's, or "Klient i ri" when there is none. The own business has the
 * same page at its own address, so a link from there leads on to it.
 */
export async function ClientBankPage({ titleKey, ownBusiness = "/business-bank", children }: {
  titleKey: MessageKey; ownBusiness?: string; children: ReactNode;
}) {
  const mode = await readMode();
  if (mode === "business") redirect(ownBusiness);
  if (mode !== "firm") return <PlaceholderPage titleKey={titleKey} />;
  const client = await openRealClient();
  // Signed out, or the client can't be read now: the page inside says so.
  if (!client && await getBusinessSession().catch(() => null)) return <NoClient titleKey={titleKey} />;
  return <>{client && <RealBooksNote company={client} />}{children}</>;
}

async function NoClient({ titleKey }: { titleKey: MessageKey }) {
  const { t } = await serverT();
  return (
    <>
      <PageHeader title={t(titleKey)} lede={t("firm.bank.noClient")} />
      <LinkButton href="/clients/new" variant="primary">{t("clientNew.cta")}</LinkButton>
    </>
  );
}

export function ClientBankScreen() {
  return <PeriodPage titleKey="nav.bank" render={async (context, { t, lang }) => {
    const { matching, till } = await getBankView(context, lang);
    const lines = [...matching.open, ...matching.matched].sort((a, b) => b.bookingDate.localeCompare(a.bookingDate));
    return (
      <>
        <PageHeader title={t("nav.bank")} lede={t("firm.bank.lede")}>
          <BankButtons base="/bank" isOwner={context.role === "owner"} t={t} />
        </PageHeader>
        <BankBalances matching={matching} t={t}><Tile label={t("firm.bank.till")} value={till} sub={t("firm.bank.tillHelp")} /></BankBalances>
        <Section title={t("firm.bank.movements")} count={lines.length}>
          {matching.open.length > 0 && (
            <p className="mb-3"><LinkButton href="/reconciliation" variant="primary">{t("firm.bank.toMatch", { count: matching.open.length })}</LinkButton></p>
          )}
          {lines.length ? (
            <List>{lines.map((line) => (
              <Row key={line.id} aside={<Eur value={line.amount} />}>
                <LineText line={line} t={t} />
                <span className="mt-1 block">
                  <StatusTag tone={line.reconciled ? "ok" : "warn"}>
                    {!line.reconciled ? t("firm.bank.unmatched")
                      : line.matchedWith ? t("firm.bank.matched", { target: line.matchedWith }) : t("firm.rec.reconciled")}
                  </StatusTag>
                </span>
              </Row>
            ))}</List>
          ) : <p className="text-ink-2">{t("business.bank.none")}</p>}
        </Section>
      </>
    );
  }} />;
}

export function ClientReconciliationScreen() {
  return <PeriodPage titleKey="nav.reconciliation" render={async (context, { t, lang }) => {
    const { matching, targets, canAsk } = await getBankView(context, lang);
    return (
      <>
        <PageHeader title={t("nav.reconciliation")} lede={t("firm.rec.lede")}>
          <LinkButton href="/bank">{t("nav.bank")}</LinkButton>
        </PageHeader>
        <BankMatchingView matching={matching} targets={targets} companyId={context.company.id} canMatch={context.role !== "owner"} canAsk={canAsk} t={t} />
      </>
    );
  }} />;
}
