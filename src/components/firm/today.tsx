// Puna e sotme: what the accountant has to do for the open client, by deadline.
import type { ReactNode } from "react";
import { formatDate, serverT } from "@/components/business/i18n";
import { Eur, LinkButton, List, Note, PageHeader, Row, Section, Tile, Tiles } from "@/components/business/parts";
import { ListTable } from "@/components/ui";
import { getOwnerRecentEntries } from "@/modules/ledger/owner-queries";
import { kosovoToday } from "@/modules/ledger/queries";
import { periodKey } from "@/modules/periods/calendar";
import { resolveBusinessPeriod } from "@/modules/periods";
import { getReports } from "@/modules/reports";
import { getFirmWorkload, resolveCompany } from "@/modules/tenancy/server";
import { adjustDeadline, deadlinePresentation, firmTodayTasks, workloadDeadline } from "./workload";
import { NoClients } from "./no-clients";
import { TaskRow } from "./today-task";
import { TodayWorkloadList } from "./today-workload-list";

export async function TodayScreen() {
  const context = await resolveCompany();
  if (context.status === "ready") return <RealTodayScreen context={context} />;
  return <NoClients title={(await serverT()).t("nav.today")} />;
}

async function RealTodayScreen({ context }: { context: Extract<Awaited<ReturnType<typeof resolveCompany>>, { status: "ready" }> }) {
  const { t } = await serverT();
  const workloads = await getFirmWorkload(context);
  const workload = workloads.find((row) => row.company_id === context.company.id);
  if (!workload) throw new Error(`firm_workload is missing company ${context.company.id}`);

  const periodResult = await resolveBusinessPeriod();
  const today = kosovoToday();
  const currentPeriod = periodResult.status === "ready"
    ? periodResult.periods.find((period) => periodKey(period) === today.slice(0, 7))
    : undefined;
  const periodContext = periodResult.status === "ready" && currentPeriod
    ? { ...periodResult, period: currentPeriod }
    : null;
  const [reports, entries] = periodContext
    ? await Promise.all([getReports(periodContext), getOwnerRecentEntries(periodContext)])
    : [null, []];

  const deadline = workloadDeadline(workload);
  const due = deadlinePresentation(deadline, t);
  const tasks: { key: string; title: string; text: ReactNode; when: string; urgent?: boolean; href: string; action: string }[] = [];

  if (deadline) tasks.push({
    key: "vat",
    title: t("firm.today.real.vat"),
    text: due.weekendReason ?? "",
    when: `${due.date} · ${due.status}`,
    urgent: (adjustDeadline(deadline)?.daysLeft ?? 1) <= 0,
    href: "/vat",
    action: t("firm.today.real.vatAction"),
  });
  if (workload.drafts_waiting) tasks.push({
    key: "drafts",
    title: t("firm.today.real.drafts", { count: workload.drafts_waiting }),
    text: t("firm.today.real.draftsText"),
    when: t("firm.today.noDeadline"),
    href: "/approve",
    action: t("firm.today.real.draftsAction"),
  });
  if (workload.bank_lines_open) tasks.push({
    key: "bank",
    title: t("firm.today.real.bank", { count: workload.bank_lines_open }),
    text: t("firm.today.real.bankText"),
    when: t("firm.today.noDeadline"),
    href: "/reconciliation",
    action: t("firm.today.real.bankAction"),
  });
  if (workload.documents_open) tasks.push({
    key: "documents",
    title: t("firm.today.real.documents", { count: workload.documents_open }),
    text: t("firm.today.real.documentsText"),
    when: t("firm.today.noDeadline"),
    href: "/documents",
    action: t("firm.today.real.documentsAction"),
  });
  if (workload.requests_open) tasks.push({
    key: "requests",
    title: t("firm.today.real.requests", { count: workload.requests_open }),
    text: t("firm.today.real.requestsText"),
    when: t("firm.today.noDeadline"),
    href: "/documents",
    action: t("firm.today.real.requestsAction"),
  });
  if (workload.months_open_before) tasks.push({
    key: "months",
    title: t("firm.today.real.months", { count: workload.months_open_before }),
    text: t("firm.today.real.monthsText"),
    when: t("firm.today.noDeadline"),
    href: "/periods",
    action: t("firm.today.real.monthsAction"),
  });

  return (
    <>
      <PageHeader title={t("nav.today")} lede={t("firm.today.real.lede", { client: context.company.name })}>
        <LinkButton href="/journal">{t("firm.today.journal")}</LinkButton>
      </PageHeader>
      <TodayWorkloadList tasks={firmTodayTasks(workloads, t)} />
      <Section title={t("firm.today.todo")} count={tasks.length}>
        {tasks.length ? (
          <ListTable columns="minmax(0,1fr) 14rem 10rem" heads={[t("export.description"), t("firm.requests.due"), ""]}>
            {tasks.map((task) => (
              <TaskRow key={task.key} title={task.title} text={task.text} when={task.when} urgent={task.urgent}
                action={<LinkButton href={task.href}>{task.action}</LinkButton>} />
            ))}
          </ListTable>
        ) : <Note>{t("firm.today.real.todoNone")}</Note>}
      </Section>
      <Section title={t("firm.today.real.balances")}>
        {reports ? (
          <Tiles>
            <Tile label={t("firm.today.real.assets")} value={reports.balance.assets.total} />
            <Tile label={t("firm.today.real.liabilities")} value={reports.balance.liabilities.total} />
            <Tile label={t("firm.today.real.netWorth")} value={reports.balance.netWorth} />
            <Tile label={t("firm.today.real.profit")} value={reports.balance.currentProfit} />
          </Tiles>
        ) : <Note>{t("firm.today.real.noPeriod")}</Note>}
      </Section>
      <Section title={t("firm.today.real.recent")}>
        {entries.length ? (
          <>
            <List>
              {entries.slice(0, 5).map((entry) => (
                <Row key={entry.id} aside={<Eur value={entry.total} />}>
                  <span className="block font-medium">{entry.entry_no} · {formatDate(entry.entry_date)}</span>
                  <span className="block text-sm text-ink-2 wrap-anywhere">{entry.description}</span>
                </Row>
              ))}
            </List>
            <p className="mt-3"><LinkButton href="/journal">{t("firm.today.journal")}</LinkButton></p>
          </>
        ) : <p className="text-sm text-ink-2">{t("firm.today.real.recentNone")}</p>}
      </Section>
    </>
  );
}
