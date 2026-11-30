// Ndihmë nga një kontabilist (opsionale): the owner does everything alone; an accountant is optional help (plan 2.1).
import Link from "next/link";
import { Button } from "@/components/ui";
import { BackupSection } from "./backup";
import { serverT } from "./i18n";
import { List, Note, PageHeader, Row, Section } from "./parts";

// The own-business pages the owner works with, each one step of doing the books alone.
const OWN_PAGES = [
  ["/business-summary", "nav.summary"],
  ["/business-documents", "nav.businessDocuments"],
  ["/sales", "nav.sales"],
  ["/expenses", "nav.expenses"],
  ["/business-bank", "nav.businessBank"],
  ["/month", "nav.month"],
  ["/business-reports", "nav.reports"],
] as const;

export async function AccountantScreen({ backup }: { backup?: string }) {
  const { t } = await serverT();

  return (
    <>
      <PageHeader title={t("business.accountant.title")} lede={t("business.accountant.lede")} />

      <div className="grid gap-x-8 lg:grid-cols-2">
        <Section title={t("business.accountant.yourself")}>
          <List>
            {OWN_PAGES.map(([href, label]) => (
              <Row
                key={href}
                aside={
                  <Link href={href} className="text-sm font-medium text-link underline">
                    {t("business.accountant.open")}
                  </Link>
                }
              >
                {t(label)}
              </Row>
            ))}
          </List>
          <Note>{t("business.accountant.law")}</Note>
        </Section>

        <Section title={t("business.accountant.help")}>
          <p className="text-ink-2">{t("business.accountant.helpText")}</p>
          <div className="mt-4">
            <Button variant="primary" disabledReason={t("business.reason.email")}>
              {t("business.accountant.invite")}
            </Button>
          </div>
          {/* DEMO ONLY: no accountant is invited. TODO(#66): with invitations, show what the
              accountant checked and fixed, and their questions. */}
          <p className="mt-4 text-sm text-ink-2">{t("business.accountant.none")}</p>
        </Section>
      </div>

      <BackupSection jobId={backup} t={t} />
    </>
  );
}
