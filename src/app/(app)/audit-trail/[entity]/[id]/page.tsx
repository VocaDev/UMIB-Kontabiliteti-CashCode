import { notFound } from "next/navigation";
import { JournalView } from "@/components/books/journal";
import { formatDate, monthName, serverT } from "@/components/business/i18n";
import { LinkButton, PageHeader } from "@/components/business/parts";
import { resolveAuditCompany } from "@/modules/audit/context";
import { isAuditId } from "@/modules/audit/history";
import { getJournal } from "@/modules/ledger/queries";
import type { AccountingPeriod } from "@/modules/periods/calendar";

export default async function AuditDetail({ params, searchParams }: PageProps<"/audit-trail/[entity]/[id]">) {
  const [{ entity, id }, { company }, i18n] = await Promise.all([params, searchParams, serverT()]);
  if ((entity !== "entry" && entity !== "period") || !isAuditId(id) || typeof company !== "string") notFound();
  const result = await resolveAuditCompany(company);
  if (result.status !== "ready" || !result.context) notFound();
  const context = result.context;
  let periodId = id;
  if (entity === "entry") {
    const { data, error } = await context.db.from("journal_entries").select("period_id")
      .eq("company_id", company).eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) notFound();
    periodId = data.period_id;
  }
  const { data: period, error } = await context.db.from("periods").select("id,year,month,status,sealed_at")
    .eq("company_id", company).eq("id", periodId).maybeSingle<AccountingPeriod & { sealed_at: string | null }>();
  if (error) throw error;
  if (!period) notFound();
  const { t } = i18n;
  const back = <LinkButton href={`/audit-trail?company=${company}`}>{t("nav.auditTrail")}</LinkButton>;
  if (entity === "period") return (
    <>
      <PageHeader title={monthName(t, period)} lede={context.company.name}>{back}</PageHeader>
      <p>{period.status === "sealed" ? t("data.periodSealed", { month: monthName(t, period) }) : t("business.monthOpen", { month: monthName(t, period) })}</p>
      {period.sealed_at && <time dateTime={period.sealed_at}>{formatDate(period.sealed_at)}</time>}
    </>
  );
  const journal = await getJournal({ ...context, period });
  const entries = journal.filter((entry) => entry.id === id);
  if (!entries.length) notFound();
  return <>{back}<JournalView {...i18n} entries={entries} period={period} readOnly /></>;
}
