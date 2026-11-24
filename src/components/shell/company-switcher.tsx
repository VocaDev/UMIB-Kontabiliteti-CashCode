"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, type KeyboardEvent, type ReactNode } from "react";
import { usePopover } from "./hooks";
import { useT } from "./i18n";
import { Icon } from "./icons";
import { BUSINESS_COMPANY_COOKIE, writeCookie } from "./preferences";

type Company = { id: string; name: string };

// Where a key moves the focus in the list, or null when the key doesn't move it.
export function moveInList(key: string, index: number, count: number): number | null {
  switch (key) {
    case "ArrowDown":
      return Math.min(index + 1, count - 1);
    case "ArrowUp":
      return Math.max(index - 1, 0);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

// The business user's companies, as a list under the company name in the top bar.
// Picking one stores it in a cookie and reloads the server data, as before.
export function CompanySwitcher({ companies, currentId, currentName, children }: {
  companies: Company[]; currentId: string; currentName: string; children: ReactNode;
}) {
  const t = useT();
  const router = useRouter();
  const { open, toggle, close, buttonRef, panelRef } = usePopover<HTMLDivElement>();
  const headingId = useId();

  const options = () => [...(panelRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];

  // Opening puts the focus on the open company, so the arrows start from there.
  useEffect(() => {
    if (open) panelRef.current?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')?.focus();
  }, [open, panelRef]);

  const choose = (id: string) => {
    if (id !== currentId) {
      writeCookie(BUSINESS_COMPANY_COOKIE, id);
      router.refresh();
    }
    close();
  };

  const onButtonKey = (event: KeyboardEvent) => {
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && !open) {
      event.preventDefault();
      toggle();
    }
  };

  const onListKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const list = options();
    const index = list.indexOf(event.target as HTMLElement);
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (index >= 0) choose(companies[index].id);
      return;
    }
    const next = moveInList(event.key, index, list.length);
    if (next === null) return;
    event.preventDefault();
    list[next]?.focus();
  };

  return (
    <div className="shell-pop-wrap">
      <button
        ref={buttonRef}
        type="button"
        className="shell-context shell-company"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t("company.current", { name: currentName })}
        title={t("data.chooseCompany")}
        onClick={toggle}
        onKeyDown={onButtonKey}
      >
        {children}
        <Icon name="chevronDown" className="shell-chevron" />
      </button>
      {open && (
        <div ref={panelRef} className="shell-pop">
          <div id={headingId} className="shell-pop-heading">
            {t("company.list", { count: companies.length })}
          </div>
          <div role="listbox" aria-labelledby={headingId} className="shell-company-list" onKeyDown={onListKey}>
            {companies.map((company) => {
              const selected = company.id === currentId;
              return (
                <div
                  key={company.id}
                  role="option"
                  tabIndex={-1}
                  aria-selected={selected}
                  className="shell-item"
                  title={company.name}
                  onClick={() => choose(company.id)}
                >
                  <span className="shell-item-name">{company.name}</span>
                  {selected && <Icon name="check" className="shell-check" />}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
