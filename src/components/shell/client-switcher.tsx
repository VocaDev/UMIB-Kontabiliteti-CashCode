"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { usePopover } from "./hooks";
import { useT } from "./i18n";
import { Icon } from "./icons";
import { CLIENTS, FIRM, PLATFORM, type Client } from "./mock-data";
import type { Mode } from "./nav-config";
import { BUSINESS_COMPANY_COOKIE, writeCookie } from "./preferences";

type Props = {
  mode: Mode;
  readOnly?: boolean;
  companies?: { id: string; name: string }[];
  client: Client;
  // On the firm's own pages no client is open, so the firm is shown instead.
  firmLevel: boolean;
  onChange: (clientId: string) => void;
};

// Shows which company is open, so nobody posts to the wrong client.
export function ClientSwitcher({ mode, client, firmLevel, readOnly, companies, onChange }: Props) {
  const t = useT();
  const router = useRouter();
  const { open, toggle, close, buttonRef, panelRef } = usePopover<HTMLDivElement>();
  const [query, setQuery] = useState("");

  // The platform admin works on the platform, not inside a company.
  if (mode === "admin") {
    return (
      <div className="shell-context">
        <span className="shell-context-name">{t("nav.group.platform")}</span>
        <span className="shell-context-sub">
          {t("platform.count", { users: PLATFORM.userCount, companies: PLATFORM.companyCount })}
        </span>
      </div>
    );
  }

  if (mode === "business" && !client.id) {
    return <div className="shell-context"><span className="shell-context-name">{t("data.companyUnavailable")}</span></div>;
  }

  const current = (
    <>
      {!firmLevel && <span className="shell-dot" style={{ backgroundColor: client.color }} />}
      <span className="shell-context-name">{firmLevel ? FIRM.name : client.name}</span>
      <span className="shell-context-sub">
        {firmLevel ? t("client.count", { count: FIRM.clientCount }) : client.nui && t("client.nui", { nui: client.nui })}
      </span>
    </>
  );

  if (mode === "business" && companies && companies.length > 1) {
    return (
      <div className="shell-context">
        <select
          className="shell-context-name min-w-0 bg-bg"
          aria-label={t("data.chooseCompany")}
          value={client.id}
          onChange={(event) => {
            writeCookie(BUSINESS_COMPANY_COOKIE, event.target.value);
            router.refresh();
          }}
        >
          {companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
        </select>
        {readOnly && <span className="shell-read-only">{t("shell.readOnly")}</span>}
      </div>
    );
  }

  if (mode !== "firm") {
    return (
      <div className="shell-context">
        {current}
        {(mode === "owner" || readOnly) && <span className="shell-read-only">{t("shell.readOnly")}</span>}
      </div>
    );
  }

  const search = query.trim().toLowerCase();
  const matches = CLIENTS.filter((c) => `${c.name} ${c.nui}`.toLowerCase().includes(search));
  const goTo = (href: string, clientId?: string) => {
    close();
    setQuery("");
    if (clientId) onChange(clientId);
    router.push(href);
  };

  return (
    <div className="shell-pop-wrap">
      <button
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
            <small>{FIRM.clientCount}</small>
          </button>
          <div className="shell-pop-heading">{t("client.recent")}</div>
          {matches.map((c) => (
            <button
              key={c.id}
              type="button"
              className="shell-item"
              aria-current={!firmLevel && c.id === client.id ? "true" : undefined}
              onClick={() => goTo("/today", c.id)}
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
