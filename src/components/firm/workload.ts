import { formatDate } from "../ui/postingDate";
import type { T } from "@/components/business/i18n";
import type { FirmWorkload } from "@/modules/tenancy/queries";

export type WorkloadDeadline = { date: string; daysLeft: number };
export type RealClient = {
  id: string;
  name: string;
  nui: string;
  color: string;
  role: "admin" | "accountant";
  open: boolean;
  vatRegistered: boolean;
  draftsWaiting: number;
  bankLinesOpen: number;
  documentsOpen: number;
  requestsOpen: number;
  monthsOpenBefore: number;
  deadline: WorkloadDeadline | null;
};

export type ClientFilter = "all" | "action" | "deadline" | "drafts" | "bank" | "requests" | "months";

export type FirmTodayTask = {
  key: string;
  companyId: string;
  companyName: string;
  title: string;
  text: string;
  when: string;
  /** The date has come or has passed. */
  urgent?: boolean;
  href: string;
  action: string;
};

export function workloadDeadline(row: { next_vat_date: string | null; vat_days_left: number | null }): WorkloadDeadline | null {
  const { next_vat_date: date, vat_days_left: daysLeft } = row;
  if (date === null && daysLeft === null) return null;
  if (date === null || daysLeft === null) throw new Error("Incomplete VAT deadline");
  return { date, daysLeft };
}

export function firmTodayTasks(workloads: FirmWorkload[], t: T): FirmTodayTask[] {
  return workloads.flatMap((workload) => {
    const tasks: FirmTodayTask[] = [];
    const deadline = workloadDeadline(workload);
    const adjustedDeadline = adjustDeadline(deadline);
    if (deadline && adjustedDeadline && adjustedDeadline.daysLeft <= 0) {
      const due = deadlinePresentation(deadline, t);
      tasks.push({
        key: `${workload.company_id}:vat`,
        companyId: workload.company_id,
        companyName: workload.company_name,
        title: t("firm.today.real.vat"),
        text: due.weekendReason ?? "",
        when: `${due.date} · ${due.status}`,
        urgent: true,
        href: "/vat",
        action: t("firm.today.real.vatAction"),
      });
    }
    if (workload.drafts_waiting) tasks.push({
      key: `${workload.company_id}:drafts`,
      companyId: workload.company_id,
      companyName: workload.company_name,
      title: t("firm.today.real.drafts", { count: workload.drafts_waiting }),
      text: t("firm.today.real.draftsText"),
      when: t("firm.today.noDeadline"),
      href: "/approve",
      action: t("firm.today.real.draftsAction"),
    });
    if (workload.bank_lines_open) tasks.push({
      key: `${workload.company_id}:bank`,
      companyId: workload.company_id,
      companyName: workload.company_name,
      title: t("firm.today.real.bank", { count: workload.bank_lines_open }),
      text: t("firm.today.real.bankText"),
      when: t("firm.today.noDeadline"),
      href: "/reconciliation",
      action: t("firm.today.real.bankAction"),
    });
    if (workload.documents_open) tasks.push({
      key: `${workload.company_id}:documents`,
      companyId: workload.company_id,
      companyName: workload.company_name,
      title: t("firm.today.real.documents", { count: workload.documents_open }),
      text: t("firm.today.real.documentsText"),
      when: t("firm.today.noDeadline"),
      href: "/documents",
      action: t("firm.today.real.documentsAction"),
    });
    if (workload.requests_open) tasks.push({
      key: `${workload.company_id}:requests`,
      companyId: workload.company_id,
      companyName: workload.company_name,
      title: t("firm.today.real.requests", { count: workload.requests_open }),
      text: t("firm.today.real.requestsText"),
      when: t("firm.today.noDeadline"),
      href: "/documents",
      action: t("firm.today.real.requestsAction"),
    });
    if (workload.months_open_before) tasks.push({
      key: `${workload.company_id}:months`,
      companyId: workload.company_id,
      companyName: workload.company_name,
      title: t("firm.today.real.months", { count: workload.months_open_before }),
      text: t("firm.today.real.monthsText"),
      when: t("firm.today.noDeadline"),
      href: "/periods",
      action: t("firm.today.real.monthsAction"),
    });
    return tasks;
  });
}

export function adjustDeadline(deadline: WorkloadDeadline | null) {
  if (!deadline) return null;
  const date = new Date(`${deadline.date}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== deadline.date) {
    throw new Error(`Invalid VAT deadline: ${deadline.date}`);
  }
  const day = date.getUTCDay();
  const shift = day === 6 ? 2 : day === 0 ? 1 : 0;
  date.setUTCDate(date.getUTCDate() + shift);
  return { date: date.toISOString().slice(0, 10), daysLeft: deadline.daysLeft + shift, shift };
}

export function deadlinePresentation(deadline: WorkloadDeadline | null, t: T) {
  const adjusted = adjustDeadline(deadline);
  if (!adjusted || !deadline) {
    return { date: null, status: t("firm.real.noVatDeadline"), weekendReason: null };
  }
  const status = adjusted.daysLeft < 0
    ? t("firm.real.daysLate", { days: Math.abs(adjusted.daysLeft) })
    : adjusted.daysLeft === 0
      ? t("firm.client.today")
      : adjusted.daysLeft === 1
        ? t("firm.real.tomorrow")
        : t("firm.client.inDays", { days: adjusted.daysLeft });
  return {
    date: formatDate(adjusted.date),
    status,
    weekendReason: adjusted.shift
      ? t("firm.real.weekendShift", { from: formatDate(deadline.date), to: formatDate(adjusted.date) })
      : null,
  };
}

function needsAction(client: RealClient) {
  const deadline = adjustDeadline(client.deadline);
  return client.draftsWaiting > 0 || client.bankLinesOpen > 0 || client.documentsOpen > 0
    || client.requestsOpen > 0 || client.monthsOpenBefore > 0 || (deadline !== null && deadline.daysLeft <= 0);
}

export function filterAndSortClients(clients: RealClient[], search: string, filter: ClientFilter) {
  const query = search.trim().toLocaleLowerCase();
  return clients
    .filter((client) => {
      if (query && !client.name.toLocaleLowerCase().includes(query) && !client.nui.toLocaleLowerCase().includes(query)) return false;
      const deadline = adjustDeadline(client.deadline);
      switch (filter) {
        case "action": return needsAction(client);
        case "deadline": return deadline !== null && deadline.daysLeft <= 0;
        case "drafts": return client.draftsWaiting > 0;
        case "bank": return client.bankLinesOpen > 0;
        case "requests": return client.requestsOpen > 0;
        case "months": return client.monthsOpenBefore > 0;
        default: return true;
      }
    })
    .sort((a, b) => {
      const aDeadline = adjustDeadline(a.deadline)?.date;
      const bDeadline = adjustDeadline(b.deadline)?.date;
      if (aDeadline !== bDeadline) {
        if (aDeadline === undefined) return 1;
        if (bDeadline === undefined) return -1;
        return aDeadline.localeCompare(bDeadline);
      }
      return a.name.localeCompare(b.name);
    });
}
