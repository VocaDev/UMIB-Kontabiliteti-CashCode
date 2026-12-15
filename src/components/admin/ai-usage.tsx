// Përdorimi i AI-së (#243): the AI calls of each company per day, the month's total and the daily limit.
import { formatDate, monthName, serverT } from "@/components/business/i18n";
import { LinkButton, Note, PageHeader, StatCell, Tiles } from "@/components/business/parts";
import { StatusTag } from "@/components/ui";
import { aiDailyLimit, getAiUsage, kosovoToday, requirePlatformAdmin, shiftMonth } from "@/modules/admin";
import { AdminTable, Pager, pageHref } from "./parts";

export async function AiUsageScreen({ month, page }: { month: string; page: number }) {
  const db = await requirePlatformAdmin();
  const [{ t }, usage] = await Promise.all([serverT(), getAiUsage(db, { month, page })]);
  const limit = aiDailyLimit();
  const [year, number] = month.split("-").map(Number);
  const name = monthName(t, { year, month: number });
  const current = month === kosovoToday().slice(0, 7);
  return (
    <>
      <PageHeader title={t("nav.aiUsage")} lede={t("admin.ai.lede")} />
      <Note>{t("admin.note")}</Note>
      <nav aria-label={t("admin.ai.month")} className="mt-6 mb-4 flex flex-wrap items-center gap-2">
        <h2 className="mr-2 text-[15px] font-semibold first-letter:uppercase">{name}</h2>
        {month > "2020-01" && <LinkButton href={pageHref("/ai-usage", { month: shiftMonth(month, -1) })}>{t("admin.ai.previousMonth")}</LinkButton>}
        {!current && <LinkButton href={pageHref("/ai-usage", { month: shiftMonth(month, 1) })}>{t("admin.ai.nextMonth")}</LinkButton>}
      </nav>
      <Tiles>
        <StatCell label={t("admin.ai.total")}>{usage.total}</StatCell>
        <StatCell label={t("admin.ai.companies")}>{usage.companies}</StatCell>
        <StatCell label={t("admin.ai.limit")}>{limit}</StatCell>
      </Tiles>
      <div className="mt-6">
        <AdminTable caption={t("nav.aiUsage")} rows={usage.rows} rowKey={(row) => `${row.day} ${row.company_id}`} empty={t("admin.ai.none", { month: name })} columns={[
          { header: t("admin.company"), cell: (row) => <span className="font-medium">{row.company_name}</span> },
          { header: t("admin.ai.day"), cell: (row) => formatDate(row.day) },
          { header: t("admin.ai.calls"), number: true, cell: (row) => row.calls },
          { header: t("admin.ai.limit"), cell: (row) => row.calls >= limit
            ? <StatusTag tone="warn">{t("admin.ai.reached", { limit })}</StatusTag>
            : <span className="text-ink-2">{t("admin.ai.within", { limit })}</span> },
        ]} />
      </div>
      <Pager path="/ai-usage" params={{ month: current ? null : month }} page={page} more={usage.more} t={t} />
    </>
  );
}
