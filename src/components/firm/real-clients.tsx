"use client";

import { useId, useState } from "react";
import { useT } from "@/components/shell/i18n";
import { useOpenClient } from "@/components/shell/open-client";
import { CLIENT_SETUP_PATH } from "./client-setup-path";
import { LinkButton, PageHeader } from "@/components/business/parts";
import type { MessageKey } from "@/components/shell/messages";
import { Button, ListCell, ListRow, ListTable, StatusTag } from "@/components/ui";
import { adjustDeadline, deadlinePresentation, filterAndSortClients, type ClientFilter, type RealClient } from "./workload";

export type { RealClient } from "./workload";

const METRICS = [
  ["draftsWaiting", "firm.real.drafts"],
  ["bankLinesOpen", "firm.real.bankLines"],
  ["documentsOpen", "firm.real.documents"],
  ["requestsOpen", "firm.real.requests"],
  ["monthsOpenBefore", "firm.real.months"],
] as const;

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
      <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,24rem)_auto] sm:justify-start">
        <div>
          <label className="sr-only" htmlFor={searchId}>{t("firm.real.searchLabel")}</label>
          <input
            id={searchId}
            className="h-10 w-full rounded-(--r) border border-input bg-field px-3 text-sm sm:h-9"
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
            className="h-10 w-full rounded-(--r) border border-input bg-field px-3 text-sm sm:h-9 sm:w-auto"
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
        <ListTable wide columns="minmax(0, 1fr) 8.5rem repeat(5, 4.5rem) 13.5rem" heads={[
          t("approve.client"), t("firm.real.nextVat"), ...METRICS.map(([, label]) => ({ label: t(label), right: true })), "",
        ]}>
          {visible.map((client) => {
            const deadline = deadlinePresentation(client.deadline, t);
            const late = (adjustDeadline(client.deadline)?.daysLeft ?? 0) < 0;
            return (
              <ListRow key={client.id}>
                <ListCell kind="title" className="flex items-start gap-2">
                  <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: client.color }} aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block wrap-anywhere">{client.name}</span>
                    <span className="flex flex-wrap gap-x-2 text-[13px] font-normal text-ink-3">
                      {client.nui && <span>{t("client.nui", { nui: client.nui })}</span>}
                      <span>{t(client.role === "admin" ? "firm.real.admin" : "firm.real.accountant")}</span>
                      <span>{t(client.vatRegistered ? "firm.real.vatRegistered" : "firm.real.vatNotRegistered")}</span>
                      {client.open && <StatusTag tone="ok">{t("firm.real.isOpen")}</StatusTag>}
                    </span>
                  </span>
                </ListCell>
                <ListCell label={`${t("firm.real.nextVat")}:`} className="basis-full">
                  {deadline.date && <span className="text-ink tabular-nums">{deadline.date} </span>}
                  <span className={`lt:block lt:text-[13px] ${late ? "font-medium text-bad" : ""}`}>{deadline.status}</span>
                  {deadline.weekendReason && <span className="block text-xs text-ink-3">{deadline.weekendReason}</span>}
                </ListCell>
                {METRICS.map(([key, label]) => {
                  const count = client[key];
                  // On a phone only the numbers that ask for something; the table shows them all.
                  return (
                    <ListCell key={key} kind="money" className={count ? "" : "hidden lt:block"}>
                      <span aria-hidden className="lt:hidden">{t(label)} </span>
                      <span aria-label={`${t(label)}: ${count}`} className={`tabular-nums ${count ? "font-medium text-ink" : "text-ink-3"}`}>{count}</span>
                    </ListCell>
                  );
                })}
                <ListCell kind="actions">
                  <Button variant="ghost" onClick={() => openClient(client.id, CLIENT_SETUP_PATH)}>{t("firm.real.setup")}</Button>
                  <Button variant={client.open ? "ghost" : "soft"} onClick={() => openClient(client.id)}>
                    {t("firm.real.open")}
                  </Button>
                </ListCell>
              </ListRow>
            );
          })}
        </ListTable>
      ) : <p className="text-sm text-ink-2">{t("firm.real.none")}</p>}
    </>
  );
}
