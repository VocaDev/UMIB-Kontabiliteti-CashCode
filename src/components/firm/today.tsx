// Puna e sotme: what the accountant has to do for the open client, by deadline.
import type { ReactNode } from "react";
import { formatDate, monthName, serverT } from "@/components/business/i18n";
import { LinkButton, List, PageHeader, Row, Section } from "@/components/business/parts";
import { DEMO_PERIOD, DEMO_TODAY, daysBetween, getFirmClient } from "@/lib/demo";
import { formatMoney } from "@/lib/money";
import { DemoBooksNote } from "./demo-note";
import { readOpenClient } from "./open-client";

export async function TodayScreen() {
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
