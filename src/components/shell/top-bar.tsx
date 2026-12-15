"use client";

import type { PlatformCounts } from "@/modules/admin";
import type { AccountingPeriod } from "@/modules/periods/calendar";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type RefObject } from "react";
import { ClientSwitcher } from "./client-switcher";
import { useTheme } from "./hooks";
import { useI18n, useT } from "./i18n";
import { Icon } from "./icons";
import type { Client } from "./mock-data";
import { FIRM_LEVEL, sectionFromPath, type Mode } from "./nav-config";
import { PeriodPicker } from "./period-picker";
import { setTheme } from "./preferences";
import { signOut } from "@/modules/tenancy/actions";

type Props = {
  mode: Mode;
  business: { role: string; companies: { id: string; name: string }[]; period: AccountingPeriod | null; periods: AccountingPeriod[] } | null;
  client: Client;
  clients?: Client[];
  firmPeriods?: { period: AccountingPeriod; periods: AccountingPeriod[] } | null;
  platformCounts: PlatformCounts | null;
  onClientChange: (clientId: string) => void;
  drawerOpen: boolean;
  onOpenMenu: () => void;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
};

export function TopBar({ mode, business, client, clients, firmPeriods, platformCounts, onClientChange, drawerOpen, onOpenMenu, menuButtonRef }: Props) {
  const t = useT();
  const section = sectionFromPath(usePathname());
  const firmLevel = mode === "firm" && section !== null && FIRM_LEVEL.includes(section);

  return (
    <header className={mode === "owner" ? "shell-top shell-top-owner" : "shell-top"}>
      <button
        ref={menuButtonRef}
        type="button"
        className="shell-menu-button"
        aria-label={t("shell.openMenu")}
        aria-controls="sidebar"
        aria-expanded={drawerOpen}
        onClick={onOpenMenu}
      >
        <Icon name="menu" />
      </button>
      {/* On a phone the company gets a row of its own under the buttons, so its name is never cut. */}
      <div className="shell-context-row">
        <ClientSwitcher mode={mode} client={client} firmLevel={firmLevel} readOnly={business?.role === "owner"} companies={business?.companies} clients={clients} platformCounts={platformCounts} onChange={onClientChange} />
      </div>
      <SearchBox />
      <div className="shell-tools">
        {/* The platform admin can't see anyone's books, so there is no period to pick. */}
        {mode === "business" || mode === "owner"
          ? business?.period && <PeriodPicker showWarning={mode === "business" && business.role !== "owner"} selected={business.period} periods={business.periods} />
          : !firmLevel && mode !== "admin" && (firmPeriods
            ? <PeriodPicker showWarning selected={firmPeriods.period} periods={firmPeriods.periods} />
            : <PeriodPicker showWarning />)}
        <ThemeButton />
        <LanguageButton />
        <SignOutButton />
      </div>
    </header>
  );
}

// UI only for now: searching comes with the backend. Ctrl K focuses it. On narrow
// screens it is a button that opens the field as a row under the top bar.
function SearchBox() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
        inputRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <form role="search" className={`shell-search ${open ? "shell-search-open" : ""}`} onSubmit={(event) => event.preventDefault()}>
        <Icon name="search" />
        <input
          ref={inputRef}
          id="shell-search"
          type="search"
          className="shell-search-input"
          placeholder={t("search.placeholder")}
          aria-label={t("search.label")}
          onKeyDown={(event) => {
            if (event.key === "Escape" && open) {
              event.preventDefault();
              setOpen(false);
              if (toggleRef.current?.offsetParent) toggleRef.current.focus();
            }
          }}
        />
        <kbd className="shell-kbd">{t("search.shortcut")}</kbd>
      </form>
      <button
        ref={toggleRef}
        type="button"
        className="shell-tool shell-search-toggle"
        aria-label={t("search.open")}
        aria-controls="shell-search"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name="search" />
      </button>
    </>
  );
}

function ThemeButton() {
  const t = useT();
  const theme = useTheme();
  const label = t(theme === "dark" ? "theme.toLight" : "theme.toDark");
  return (
    <button
      type="button"
      className="shell-tool"
      aria-label={label}
      title={label}
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
    >
      <Icon name="moon" className="shell-moon" />
      <Icon name="sun" className="shell-sun" />
    </button>
  );
}

function LanguageButton() {
  const { lang, setLang, t } = useI18n();
  const label = t("lang.change", { lang: t("lang.code") });
  return (
    <button type="button" className="shell-tool" aria-label={label} title={label} onClick={() => setLang(lang === "sq" ? "en" : "sq")}>
      {t("lang.code")}
    </button>
  );
}

function SignOutButton() {
  const t = useT();
  const label = t("auth.signOut");
  return (
    <form action={signOut}>
      <button type="submit" className="shell-tool" aria-label={label} title={label}>
        <Icon name="signOut" />
      </button>
    </form>
  );
}
