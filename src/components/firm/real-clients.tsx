"use client";

import { useId, useState } from "react";
import { useT } from "@/components/shell/i18n";
import { useOpenClient } from "@/components/shell/open-client";
import { CLIENT_SETUP_PATH } from "./client-setup-path";
import { LinkButton, PageHeader } from "@/components/business/parts";
import type { MessageKey } from "@/components/shell/messages";
import { Button, StatusTag } from "@/components/ui";
import { deadlinePresentation, filterAndSortClients, type ClientFilter, type RealClient } from "./workload";

export type { RealClient } from "./workload";

const filters: { value: ClientFilter; label: MessageKey }[] = [
  { value: "all", label: "firm.real.filter.all" },
  { value: "action", label: "firm.real.filter.action" },
  { value: "deadline", label: "firm.real.filter.deadline" },
  { value: "drafts", label: "firm.real.filter.drafts" },
  { value: "bank", label: "firm.real.filter.bank" },
  { value: "requests", label: "firm.real.filter.requests" },
  { value: "months", label: "firm.real.filter.months" },
];

export function RealClientList({ clients }: { clients: RealClient[] }) {
  const t = useT();
  const openClient = useOpenClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ClientFilter>("all");
  const searchId = useId();
  const filterId = useId();
  const visible = filterAndSortClients(clients, search, filter);

  return (
    <>
      <PageHeader title={t("nav.clients")} lede={t("firm.real.lede", { count: visible.length })}>
        <LinkButton href="/clients/new" variant="primary">{t("clientNew.cta")}</LinkButton>
      </PageHeader>
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <label className="sr-only" htmlFor={searchId}>{t("firm.real.searchLabel")}</label>
          <input
            id={searchId}
            className="w-full rounded-(--r) border border-rule bg-bg px-3 py-2 text-sm"
            type="search"
            placeholder={t("firm.real.search")}
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
        </div>
        <div>
          <label className="sr-only" htmlFor={filterId}>{t("firm.real.filter.label")}</label>
          <select
            id={filterId}
            className="w-full rounded-(--r) border border-rule bg-bg px-3 py-2 text-sm sm:w-auto"
            value={filter}
            onChange={(event) => {
              const selected = filters.find(({ value }) => value === event.currentTarget.value);
              if (selected) setFilter(selected.value);
            }}
          >
            {filters.map(({ value, label }) => <option key={value} value={value}>{t(label)}</option>)}
          </select>
        </div>
      </div>
      {visible.length ? (
        <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule">
          {visible.map((client) => {
            const deadline = deadlinePresentation(client.deadline, t);
            const metrics = [
              ["draftsWaiting", "firm.real.drafts"],
              ["bankLinesOpen", "firm.real.bankLines"],
              ["documentsOpen", "firm.real.documents"],
              ["requestsOpen", "firm.real.requests"],
              ["monthsOpenBefore", "firm.real.months"],
            ] as const;
            return (
              <li key={client.id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-start gap-2">
                    <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: client.color }} aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="font-medium wrap-anywhere">{client.name}</p>
                      <p className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
                        {client.nui && <span>{t("client.nui", { nui: client.nui })}</span>}
                        <StatusTag tone="info">{t(client.role === "admin" ? "firm.real.admin" : "firm.real.accountant")}</StatusTag>
                        <StatusTag tone={client.vatRegistered ? "info" : "ok"}>
                          {t(client.vatRegistered ? "firm.real.vatRegistered" : "firm.real.vatNotRegistered")}
                        </StatusTag>
                        {client.open && <StatusTag tone="ok">{t("firm.real.isOpen")}</StatusTag>}
                      </p>
                      <p className="mt-2 text-sm text-ink-2">
                        <span className="font-medium text-ink">{t("firm.real.nextVat")}:</span>{" "}
                        {deadline.date ? `${deadline.date} · ${deadline.status}` : deadline.status}
                      </p>
                      {deadline.weekendReason && <p className="text-xs text-ink-2">{deadline.weekendReason}</p>}
                      <dl aria-label={t("firm.real.workload")} className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3 lg:grid-cols-5">
                        {metrics.map(([key, label]) => {
                          const count = client[key];
                          return (
                            <div key={key} className="min-w-0">
                              <dt className="text-ink-3">{t(label)}</dt>
                              <dd><span aria-label={`${t(label)}: ${count}`}>{count}</span></dd>
                            </div>
                          );
                        })}
                      </dl>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="ghost" onClick={() => openClient(client.id, CLIENT_SETUP_PATH)}>{t("firm.real.setup")}</Button>
                  <Button variant={client.open ? "ghost" : "soft"} onClick={() => openClient(client.id)}>
                    {t("firm.real.open")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : <p className="text-sm text-ink-2">{t("firm.real.none")}</p>}
    </>
  );
}
