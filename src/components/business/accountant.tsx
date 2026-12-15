// Ndihmë nga një kontabilist (opsionale): the owner does everything alone; an accountant is optional help (plan 2.1).
import Link from "next/link";
import { PeopleList } from "@/components/people/people-list";
import { InviteForm } from "@/components/people/invite-form";
import { rolesToInvite } from "@/modules/tenancy/people";
import { resolveCompany } from "@/modules/tenancy/queries";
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
  const context = await resolveCompany().catch(() => null);
  // This page is about an accountant's help, so it offers only that role of the ones the user may invite.
  const roles = rolesToInvite(context?.status === "ready" ? context.role : "").filter((role) => role === "accountant");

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
          {context?.status === "ready" && roles.length > 0
            ? <div className="mt-4"><InviteForm companyId={context.company.id} roles={roles} /></div>
            : <p className="mt-4 text-sm text-ink-2">{t("business.accountant.none")}</p>}
        </Section>
      </div>
      {context?.status === "ready" && (
        <PeopleList db={context.db} companyId={context.company.id} canInvite={context.role !== "owner"} />
      )}

      <BackupSection jobId={backup} t={t} />
    </>
  );
}
