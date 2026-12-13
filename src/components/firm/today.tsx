// Puna e sotme: what the accountant has to do for the open client, by deadline.
import type { ReactNode } from "react";
import { formatDate, monthName, serverT } from "@/components/business/i18n";
import { Eur, LinkButton, List, Note, PageHeader, Row, Section, Tile, Tiles } from "@/components/business/parts";
import { DEMO_PERIOD, DEMO_TODAY, daysBetween, getFirmClient } from "@/lib/demo";
import { formatMoney } from "@/lib/money";
import { readMode } from "@/components/shell/server";
import { getOwnerRecentEntries } from "@/modules/ledger/owner-queries";
import { kosovoToday } from "@/modules/ledger/queries";
import { periodKey } from "@/modules/periods/calendar";
import { resolveBusinessPeriod } from "@/modules/periods";
import { getReports } from "@/modules/reports";
import { getFirmWorkload, resolveCompany } from "@/modules/tenancy/queries";
import { deadlinePresentation, type WorkloadDeadline } from "./workload";
import { DemoBooksNote } from "./demo-note";
import { readOpenClient } from "./open-client";

export async function TodayScreen() {
  if ((await readMode()) !== "firm") return <DemoTodayScreen />;
  const context = await resolveCompany();
  if (context.status === "ready") return <RealTodayScreen context={context} />;
  return <DemoTodayScreen />;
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

  let deadline: WorkloadDeadline | null = null;
  if (workload.next_vat_date !== null) {
    if (workload.vat_days_left === null) throw new Error(`firm_workload returned an incomplete VAT deadline for ${context.company.id}`);
    deadline = { date: workload.next_vat_date, daysLeft: workload.vat_days_left };
  } else if (workload.vat_days_left !== null) {
    throw new Error(`firm_workload returned an incomplete VAT deadline for ${context.company.id}`);
  }
  const due = deadlinePresentation(deadline, t);
  const tasks: { key: string; title: string; text: ReactNode; when: string; href: string; action: string }[] = [];

  if (deadline) tasks.push({
    key: "vat",
    title: t("firm.today.real.vat"),
    text: due.weekendReason ?? "",
    when: `${due.date} · ${due.status}`,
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
      <Section title={t("firm.today.todo")} count={tasks.length}>
        {tasks.length ? (
          <List>
            {tasks.map((task) => (
              <Row key={task.key} aside={<LinkButton href={task.href}>{task.action}</LinkButton>}>
                <span className="block font-medium">{task.title}</span>
                {task.text && <span className="block text-sm text-ink-2">{task.text}</span>}
                <span className="mt-1 block text-xs text-ink-2">{task.when}</span>
              </Row>
            ))}
          </List>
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

async function DemoTodayScreen() {
  const { t } = await serverT();
  const { client, companyId } = await readOpenClient();
  const status = await getFirmClient(client.id);
  const month = monthName(t, DEMO_PERIOD);
  if (!status) return null;

  const days = daysBetween(DEMO_TODAY, status.deadline.date);
  // A task is a title, a line under it, when it is due and where it is done.
  const tasks: { key: string; title: string; text: ReactNode; when: string; href: string; action: string }[] = [];

  if (!status.vatFiled) {
    const nui = status.missingNui.length ? ` ${t("firm.today.vat.nui", { names: status.missingNui.join(", ") })}` : "";
    tasks.push({
      key: "vat",
      title: t("firm.today.vat", { month }),
      text: `${t("firm.today.vat.text", { amount: formatMoney(status.vatDue) })}${nui}`,
      when: `${formatDate(status.deadline.date)} · ${days === 0 ? t("firm.client.today") : t("firm.client.inDays", { days })}`,
      href: "/vat",
      action: t("firm.today.vat.action"),
    });
  }
  if (status.unreconciled) {
    tasks.push({
      key: "bank",
      title: t("firm.today.bank", { count: status.unreconciled }),
      text: t("firm.today.bank.text", { amount: formatMoney(status.bankDifference) }),
      when: t("firm.today.noDeadline"),
      href: "/reconciliation",
      action: t("firm.today.bank.action"),
    });
  }
  if (status.newDocuments) {
    tasks.push({
      key: "documents",
      title: t("firm.today.documents", { count: status.newDocuments }),
      text: t("firm.today.documents.text"),
      when: t("firm.today.noDeadline"),
      href: "/documents",
      action: t("firm.today.documents.action"),
    });
  }
  if (status.questions) {
    tasks.push({
      key: "questions",
      title: t("firm.today.questions", { count: status.questions }),
      text: t("firm.today.questions.text"),
      when: t("firm.today.noDeadline"),
      href: "/periods",
      action: t("firm.today.questions.action"),
    });
  }
  tasks.push({
    key: "seal",
    title: t("firm.today.seal", { month }),
    text: status.left ? t("firm.today.seal.left", { count: status.left }) : t("firm.today.seal.ready"),
    when: formatDate("2026-11-30"),
    href: "/periods",
    action: t("firm.today.seal.action"),
  });

  return (
    <>
      <DemoBooksNote companyId={companyId} />
      <PageHeader title={t("nav.today")} lede={t("firm.today.lede", { client: client.name, month })}>
        <LinkButton href="/journal">{t("firm.today.journal")}</LinkButton>
      </PageHeader>
      <Section title={t("firm.today.todo")} count={tasks.length}>
        <List>
          {tasks.map((task) => (
            <Row key={task.key} aside={<LinkButton href={task.href}>{task.action}</LinkButton>}>
              <span className="block font-medium">{task.title}</span>
              <span className="block text-sm text-ink-2">{task.text}</span>
              <span className="mt-1 block text-xs text-ink-2">{task.when}</span>
            </Row>
          ))}
        </List>
      </Section>
    </>
  );
}
