"use client";

import { useT } from "@/components/shell/i18n";
import { useOpenClient } from "@/components/shell/open-client";
import type { FirmTodayTask } from "./workload";
import { Button, ListTable } from "@/components/ui";
import { TaskRow } from "./today-task";
import { Section } from "@/components/business/parts";

export function navigateToTodayTask(task: FirmTodayTask, openClient: (clientId: string, href: string) => void) {
  openClient(task.companyId, task.href);
}

export function TodayWorkloadList({ tasks }: { tasks: FirmTodayTask[] }) {
  const t = useT();
  const openClient = useOpenClient();

  return (
    <Section title={t("firm.today.real.acrossClients")} count={tasks.length}>
      {tasks.length ? (
        <ListTable columns="minmax(0,1fr) 10rem 14rem 10rem" heads={[t("export.description"), t("approve.client"), t("firm.requests.due"), ""]}>
          {tasks.map((task) => (
            <TaskRow key={task.key} title={task.title} text={task.text} client={task.companyName} when={task.when} urgent={task.urgent}
              action={<Button variant="soft" onClick={() => navigateToTodayTask(task, openClient)}>{task.action}</Button>} />
          ))}
        </ListTable>
      ) : <p className="text-sm text-ink-2">{t("firm.today.real.noFirmTasks")}</p>}
    </Section>
  );
}
