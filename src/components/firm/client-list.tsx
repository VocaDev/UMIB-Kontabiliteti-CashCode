"use client";

// The client cards on Klientët, with the filters of the prototype. Every client is a card, not a
// table row, so it fits a phone. Opening a client makes it the open client and goes to Puna e sotme.
import { useState } from "react";
import { useT } from "@/components/shell/i18n";
import type { MessageKey } from "@/components/shell/messages";
import { useOpenClient } from "@/components/shell/open-client";
import { Button, StatusTag } from "@/components/ui";

export type ClientCard = {
  id: string;
  name: string;
  nui: string;
  color: string;
  who: string;
  mine: boolean;
  deadlineKind: "vat" | "close" | "payroll";
  deadlineDate: string; // 20.11.2026
  days: number; // from today to the deadline
  vatFiled: boolean;
  vatDue: string; // formatted, "2 316,40"
  unreconciled: number;
  newDocuments: number;
  left: number;
  needsAction: boolean;
};

const FILTERS = [
  ["all", "firm.filter.all"],
  ["due", "firm.filter.due"],
  ["unreconciled", "firm.filter.unreconciled"],
  ["mine", "firm.filter.mine"],
] as const satisfies readonly (readonly [string, MessageKey])[];
type Filter = (typeof FILTERS)[number][0];

const MATCH: Record<Filter, (card: ClientCard) => boolean> = {
  all: () => true,
  due: (card) => card.needsAction,
  unreconciled: (card) => card.unreconciled > 0,
  mine: (card) => card.mine,
};

const KIND: Record<ClientCard["deadlineKind"], MessageKey> = {
  vat: "firm.kind.vat",
  close: "firm.kind.close",
  payroll: "firm.kind.payroll",
};

export function ClientList({ cards, month }: { cards: ClientCard[]; month: string }) {
  const t = useT();
  const openClient = useOpenClient();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const shown = cards.filter((card) => MATCH[filter](card) && `${card.name} ${card.nui}`.toLowerCase().includes(search));

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("firm.filter.label")} className="flex flex-wrap gap-2">
          {FILTERS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className="h-9 rounded-(--r) bg-soft px-3 text-sm font-medium text-ink hover:bg-soft-2 aria-pressed:bg-primary aria-pressed:text-primary-ink"
            >
              {t(label)} · {cards.filter(MATCH[key]).length}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("client.search")}
          aria-label={t("client.search")}
          className="h-9 min-w-0 flex-1 basis-48 rounded-(--r) border border-input bg-field px-3 text-ink placeholder:text-ink-3"
        />
      </div>

      {shown.length ? (
        <ul className="flex flex-col gap-3">
          {shown.map((card) => (
            <li key={card.id} className="rounded-(--r-lg) border border-rule p-4">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1 basis-56">
                  <span className="flex items-center gap-2 font-medium">
                    <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: card.color }} />
                    <span className="min-w-0 break-words">{card.name}</span>
                  </span>
                  <span className="block text-sm text-ink-2">{t("client.nui", { nui: card.nui })}</span>
                </div>
                <Button variant="primary" onClick={() => openClient(card.id)} aria-label={t("firm.client.openNamed", { name: card.name })}>
                  {t("firm.client.open")}
                </Button>
              </div>

              <p className={`mt-3 text-sm ${card.needsAction ? "font-medium text-bad" : "text-ink-2"}`}>
                {t(KIND[card.deadlineKind])}: {card.deadlineDate} ·{" "}
                {card.days < 0
                  ? t("firm.client.late", { days: -card.days })
                  : card.days === 0
                    ? t("firm.client.today")
                    : t("firm.client.inDays", { days: card.days })}
              </p>

              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
                <div>
                  <dt className="text-xs text-ink-2">{t("firm.client.vat", { month })}</dt>
                  <dd className="mt-0.5">
                    <StatusTag tone={card.vatFiled ? "ok" : "bad"}>{t(card.vatFiled ? "firm.vat.filed" : "firm.vat.unfiled")}</StatusTag>
                    {!card.vatFiled && <span className="mt-0.5 block text-xs text-ink-2">{t("firm.client.toPay", { amount: card.vatDue })}</span>}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-2">{t("firm.client.unreconciled")}</dt>
                  <dd className="mt-0.5 font-medium">{card.unreconciled || "–"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-2">{t("firm.client.documents")}</dt>
                  <dd className="mt-0.5 font-medium">{card.newDocuments || "–"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-2">{t("firm.client.close", { month })}</dt>
                  <dd className="mt-0.5 font-medium">{card.left ? t("firm.client.left", { count: card.left }) : t("firm.client.ready")}</dd>
                </div>
              </dl>
              <p className="mt-2 text-xs text-ink-2">{t("firm.client.who", { name: card.who })}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink-2">{t("firm.clients.none")}</p>
      )}
    </>
  );
}
