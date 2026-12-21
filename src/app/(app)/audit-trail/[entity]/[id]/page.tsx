import { notFound } from "next/navigation";
import { JournalView } from "@/components/books/journal";
import { formatDate, monthName, serverT } from "@/components/business/i18n";
import { LinkButton, PageHeader } from "@/components/business/parts";
import { resolveAuditCompany } from "@/modules/audit/context";
import { auditPresentation, isAuditId, type AuditRow } from "@/modules/audit/history";
import { auditActorNames } from "@/modules/audit/history-queries";
import { getJournal } from "@/modules/ledger/queries";
import type { AccountingPeriod } from "@/modules/periods/calendar";

export default async function AuditDetail({ params, searchParams }: PageProps<"/audit-trail/[entity]/[id]">) {
  const [{ entity, id }, { company }, i18n] = await Promise.all([params, searchParams, serverT()]);
  if (typeof company !== "string" || !["entry","period","event"].includes(entity)) notFound();
  if (entity === "event" ? !/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > BigInt("9223372036854775807") : !isAuditId(id)) notFound();
  const result = await resolveAuditCompany(company);
  if (result.status !== "ready" || !result.context) notFound();
  const context = result.context;
  const { t } = i18n;
  const back = <LinkButton href={`/audit-trail?company=${company}`}>{t("nav.auditTrail")}</LinkButton>;
  // Invitation records cannot be read directly. The audit row itself is the authorized historical record.
  if (entity === "event") {
    const { data, error } = await context.db.from("audit_log")
      .select("id::text,at,user_id,actor,action,entity,entity_id,data")
      .eq("company_id",company).eq("id",id).maybeSingle<AuditRow>();
    if (error) throw error;
    if (!data) notFound();
    const item = auditPresentation(data, await auditActorNames(context,[data]),t);
    const time = new Intl.DateTimeFormat(i18n.lang,{timeZone:"Europe/Belgrade",dateStyle:"short",timeStyle:"short"});
    return <><PageHeader title={item.action} lede={context.company.name}>{back}</PageHeader>
      <dl className="grid gap-2"><dt>{t("audit.time")}</dt><dd>{time.format(new Date(data.at))}</dd>
        <dt>{t("audit.person")}</dt><dd>{item.person}</dd>
        <dt>{t("export.description")}</dt><dd className="wrap-anywhere">{item.description}</dd></dl>
    </>;
  }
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
