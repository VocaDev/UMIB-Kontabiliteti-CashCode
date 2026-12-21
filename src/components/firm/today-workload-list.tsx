"use client";

import { useT } from "@/components/shell/i18n";
import { useOpenClient } from "@/components/shell/open-client";
import type { FirmTodayTask } from "./workload";
import { Button } from "@/components/ui";
import { List, Row, Section } from "@/components/business/parts";

export function navigateToTodayTask(task: FirmTodayTask, openClient: (clientId: string, href: string) => void) {
  openClient(task.companyId, task.href);
}

export function TodayWorkloadList({ tasks }: { tasks: FirmTodayTask[] }) {
  const t = useT();
  const openClient = useOpenClient();

  return (
    <Section title={t("firm.today.real.acrossClients")} count={tasks.length}>
      {tasks.length ? (
        <List>
          {tasks.map((task) => (
            <Row
              key={task.key}
              aside={<Button variant="soft" onClick={() => navigateToTodayTask(task, openClient)}>{task.action}</Button>}
            >
              <span className="block font-medium">{task.title}</span>
              <span className="block text-sm text-ink-2">{task.companyName}</span>
              {task.text && <span className="block text-sm text-ink-2">{task.text}</span>}
              <span className="mt-1 block text-xs text-ink-2">{task.when}</span>
            </Row>
          ))}
        </List>
      ) : <p className="text-sm text-ink-2">{t("firm.today.real.noFirmTasks")}</p>}
    </Section>
  );
}
