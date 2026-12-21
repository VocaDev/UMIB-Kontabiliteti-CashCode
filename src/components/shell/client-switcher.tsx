"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PlatformCounts } from "@/modules/admin";
import { CompanySwitcher } from "./company-switcher";
import { usePopover } from "./hooks";
import { useT } from "./i18n";
import { Icon } from "./icons";
import { CLIENTS, FIRM, type Client } from "./mock-data";
import type { Mode } from "./nav-config";

type Props = {
  mode: Mode;
  readOnly?: boolean;
  companies?: { id: string; name: string }[];
  client: Client;
  // On the firm's own pages no client is open, so the firm is shown instead.
  firmLevel: boolean;
  /** The freelance accountant's real clients (#226); empty while the user has none, and the sample clients show. */
  clients?: Client[];
  /** Read from the database for the platform admin; null shows no counts. */
  platformCounts?: PlatformCounts | null;
  onChange: (clientId: string) => void;
};

// Shows which company is open, so nobody posts to the wrong client.
export function ClientSwitcher({ mode, client, firmLevel, readOnly, companies, clients = [], platformCounts, onChange }: Props) {
  const t = useT();
  const router = useRouter();
  const { open, toggle, close, buttonRef, panelRef } = usePopover<HTMLDivElement>();
  const [query, setQuery] = useState("");

  // The platform admin works on the platform, not inside a company.
  if (mode === "admin") {
    return (
      <div className="shell-context">
        <span className="shell-context-name">{t("nav.group.platform")}</span>
        {platformCounts && <span className="shell-context-sub">{t("platform.count", platformCounts)}</span>}
      </div>
    );
  }

  const usesCompany = mode === "business" || mode === "owner";
  const viewOnly = mode === "owner" || readOnly;
  if (usesCompany && !client.id) {
    return <div className="shell-context"><span className="shell-context-name">{t("data.companyUnavailable")}</span></div>;
  }

  const current = (
    <>
      {!firmLevel && <span className="shell-dot" style={{ backgroundColor: client.color }} />}
      <span className="shell-context-name">{firmLevel ? (clients.length > 0 ? t("firm.real.office") : FIRM.name) : client.name}</span>
      <span className="shell-context-sub">
        {firmLevel ? t("client.count", { count: clients.length || FIRM.clientCount }) : client.nui && t("client.nui", { nui: client.nui })}
      </span>
    </>
  );

  if (usesCompany && companies && companies.length > 1) {
    return (
      <CompanySwitcher companies={companies} currentId={client.id}>
        {current}
        {viewOnly && <span className="shell-read-only">{t("shell.readOnly")}</span>}
      </CompanySwitcher>
    );
  }

  if (mode !== "firm") {
    return (
      <div className="shell-context">
        {current}
        {viewOnly && <span className="shell-read-only">{t("shell.readOnly")}</span>}
      </div>
    );
  }

  const search = query.trim().toLowerCase();
  const real = clients.length > 0;
  const matches = (real ? clients : CLIENTS).filter((c) => `${c.name} ${c.nui}`.toLowerCase().includes(search));
  const goTo = (href: string, clientId?: string) => {
    close();
    setQuery("");
    if (clientId) onChange(clientId);
    router.push(href);
    // The layout reads the open client's months (the month picker); push alone doesn't render it again.
    router.refresh();
  };

  return (
    <div className="shell-pop-wrap">
      <button
        id="firm-client-switcher"
        ref={buttonRef}
        type="button"
        className="shell-context"
        aria-haspopup="dialog"
        aria-expanded={open}
        title={t("client.switch")}
        onClick={toggle}
      >
        {current}
        <Icon name="chevronDown" className="shell-chevron" />
      </button>
      {open && (
        <div ref={panelRef} className="shell-pop" role="dialog" aria-label={t("client.switch")}>
          <input
            type="search"
            className="shell-pop-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("client.search")}
            aria-label={t("client.search")}
          />
          <div className="shell-pop-heading">{t("nav.group.office")}</div>
          <button type="button" className="shell-item" onClick={() => goTo("/clients")}>
            {t("client.all")}
            <small>{real ? clients.length : FIRM.clientCount}</small>
          </button>
          <div className="shell-pop-heading">{t("client.recent")}</div>
          {matches.map((c) => (
            <button
              key={c.id}
              type="button"
              className="shell-item"
              aria-current={!firmLevel && c.id === client.id ? "true" : undefined}
              // A real client opens on its journal: Puna e sotme still shows sample data (#235).
              onClick={() => goTo(real ? "/journal" : "/today", c.id)}
            >
              <span className="shell-dot" style={{ backgroundColor: c.color }} />
              <span className="shell-item-name">{c.name}</span>
              <small>{c.nui}</small>
            </button>
          ))}
          {matches.length === 0 && <p className="shell-pop-note">{t("client.none")}</p>}
        </div>
      )}
    </div>
  );
}
