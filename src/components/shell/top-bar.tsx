"use client";

import type { PlatformCounts } from "@/modules/admin";
import type { AccountingPeriod } from "@/modules/periods/calendar";
import { usePathname } from "next/navigation";
import { SearchBox } from "./search-box";
import type { RefObject } from "react";
import type { Client } from "./client";
import { ClientSwitcher } from "./client-switcher";
import { useTheme } from "./hooks";
import { useI18n, useT } from "./i18n";
import { Icon } from "./icons";
import { FIRM_LEVEL, sectionFromPath, type Mode } from "./nav-config";
import { PeriodPicker } from "./period-picker";
import { setTheme } from "./preferences";
import { ANY_TAB } from "@/lib/frame-guard";
import { signOut } from "@/modules/tenancy/actions";

type Props = {
  mode: Mode;
  business: { role: string; companies: { id: string; name: string }[]; period: AccountingPeriod | null; periods: AccountingPeriod[] } | null;
  client: Client | null;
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
      {/* On a phone the company and the month get a row of their own under the buttons, so the name is never cut. */}
      <div className="shell-context-row">
        <ClientSwitcher mode={mode} client={client} firmLevel={firmLevel} readOnly={business?.role === "owner"} companies={business?.companies} clients={clients} platformCounts={platformCounts} onChange={onClientChange} />
      </div>
      <SearchBox key={mode + (client?.id ?? "")} mode={mode} />
      <div className="shell-tools">
        {/* The platform admin can't see anyone's books, so there is no period to pick. */}
        {mode === "business" || mode === "owner"
          ? business?.period && <PeriodPicker showWarning={mode === "business" && business.role !== "owner"} selected={business.period} periods={business.periods} />
          : !firmLevel && firmPeriods && <PeriodPicker showWarning selected={firmPeriods.period} periods={firmPeriods.periods} />}
        <ThemeButton />
        <LanguageButton />
        <SignOutButton />
      </div>
    </header>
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
    <form action={signOut} {...{ [ANY_TAB]: "" }}>
      <button type="submit" className="shell-tool" aria-label={label} title={label}>
        <Icon name="signOut" />
      </button>
    </form>
  );
}
