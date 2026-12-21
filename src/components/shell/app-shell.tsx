"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { PlatformCounts } from "@/modules/admin";
import type { AccountingPeriod } from "@/modules/periods/calendar";
import type { Client } from "./client";
import { OtherTabNotice, useFrameGuard, type ServerFrame } from "./frame-guard";
import { useRequiredPrompt } from "./required-prompt";
import { ShortcutList } from "./shortcut-list";
import { OpenClientContext } from "./open-client";
import { ModeSwitcher } from "./mode-switcher";
import { HOME, type Badges, type Mode } from "./nav-config";
import { CLIENT_COOKIE, MODE_COOKIE, THEME_KEY, readStorage, writeCookie } from "./preferences";
import { Sidebar, type ShellUser } from "./sidebar";
import { TopBar } from "./top-bar";
import "./shell.css";

// The app frame: sidebar, top bar and the page. The mode in `server` comes from readMode()
// in server.ts; the components below get the mode as a prop and never read it.
type BusinessContext = {
  company: { id: string; name: string; nui: string | null; color: string | null };
  role: "admin" | "accountant" | "owner";
  companies: { id: string; name: string }[];
  period: AccountingPeriod | null;
  periods: AccountingPeriod[];
};

export function AppShell({ server, business, firmClients = [], firmPeriods = null, platformAdmin = false, platformCounts = null, user = null, badges = {}, children }: {
  /** The mode and the company the layout has just read on the server (#386). */
  server: ServerFrame & { mode: Mode };
  business: BusinessContext | null;
  /** The freelance accountant's clients (#226); empty while there is none. */
  firmClients?: Client[];
  /** The open real client's months, for the period picker (#226). */
  firmPeriods?: { period: AccountingPeriod; periods: AccountingPeriod[] } | null;
  /** From the database, never the mode cookie (#243): only then "Shiko si" offers the admin mode. */
  platformAdmin?: boolean;
  platformCounts?: PlatformCounts | null;
  user?: ShellUser | null;
  badges?: Badges;
  children: ReactNode;
}) {
  const router = useRouter();
  const [previewMode, setMode] = useState(server.mode);
  const mode = platformAdmin ? previewMode : server.mode;
  const [clientId, setClientId] = useState(server.companyId);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const usesCompany = mode === "business" || mode === "owner";

  // The freelance preview and own-business memberships have separate selections.
  const ownBusiness = {
    id: business?.company.id ?? "",
    short: business?.company.name ?? "",
    name: business?.company.name ?? "",
    nui: business?.company.nui ?? "",
    color: business?.company.color ?? "var(--link)",
  };
  const client = mode === "firm" ? firmClients.find((c) => c.id === clientId) ?? firmClients[0] ?? null
    : usesCompany ? ownBusiness : null;

  // The frame follows what the server read last (#386): each render of the layout sends a new `server`, also
  // when its company is the one it sent before, so the frame never keeps a choice the page doesn't show.
  const [shown, setShown] = useState(server);
  if (shown !== server) {
    setShown(server);
    setMode(server.mode);
    setClientId(server.companyId);
  }
  const guard = useFrameGuard({ mode, companyId: client?.id || null }, server);
  useRequiredPrompt();

  useEffect(() => {
    // Until the user picks a theme, follow the OS setting, also when it changes.
    const dark = matchMedia("(prefers-color-scheme: dark)");
    const followOs = () => {
      if (!readStorage(THEME_KEY)) document.documentElement.dataset.theme = dark.matches ? "dark" : "light";
    };
    // The drawer only exists on narrow screens.
    const wide = matchMedia("(min-width: 821px)");
    const closeDrawerWhenWide = () => {
      if (wide.matches) setDrawerOpen(false);
    };
    dark.addEventListener("change", followOs);
    wide.addEventListener("change", closeDrawerWhenWide);
    return () => {
      dark.removeEventListener("change", followOs);
      wide.removeEventListener("change", closeDrawerWhenWide);
    };
  }, []);

  const closeDrawer = useCallback(() => {
    // The page is inert while the drawer is open, so close it first, then focus the button.
    flushSync(() => setDrawerOpen(false));
    menuButtonRef.current?.focus();
  }, []);

  // While the drawer is open, focus is in it and Escape closes it.
  useEffect(() => {
    if (!drawerOpen) return;
    document.querySelector<HTMLElement>("#sidebar a")?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) closeDrawer();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, closeDrawer]);

  const openClient = useCallback((id: string) => {
    setClientId(id);
    writeCookie(CLIENT_COOKIE, id);
  }, []);

  // Only the platform admin's "Shiko si" changes the mode; everyone else keeps the mode of the sign-in.
  const changeMode = (next: Mode) => {
    setMode(next);
    writeCookie(MODE_COOKIE, next);
    router.push(`/${HOME[next]}`);
    router.refresh();
  };

  return (
    <OpenClientContext value={openClient}>
    <div className="shell">
      <ShortcutList mode={mode} drawerOpen={drawerOpen} />
      <Sidebar badges={badges} user={user} mode={mode} client={client} open={drawerOpen} onNavigate={() => setDrawerOpen(false)} />
      {drawerOpen && <div className="shell-scrim" onClick={closeDrawer} aria-hidden="true" />}
      <div className="shell-main" inert={drawerOpen}>
        <TopBar
          mode={mode}
          client={client}
          clients={mode === "firm" ? firmClients : undefined}
          firmPeriods={mode === "firm" ? firmPeriods : null}
          business={usesCompany ? business : null}
          platformCounts={platformCounts}
          onClientChange={openClient}
          drawerOpen={drawerOpen}
          onOpenMenu={() => setDrawerOpen(true)}
          menuButtonRef={menuButtonRef}
        />
        <main className="shell-page">
          {guard.refused && <OtherTabNotice onReload={guard.reload} />}
          {children}
        </main>
        {platformAdmin && <ModeSwitcher mode={mode} platformAdmin={platformAdmin} onChange={changeMode} />}
      </div>
    </div>
    </OpenClientContext>
  );
}
