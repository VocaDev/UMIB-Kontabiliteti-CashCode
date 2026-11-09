"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment } from "react";
import { useIsWide, useSidebar } from "./hooks";
import { useT } from "./i18n";
import { Icon, LogoMark } from "./icons";
import { USERS, type Client } from "./mock-data";
import { HAS_SETTINGS, MENUS, SECTIONS, type MenuGroup, type Mode } from "./nav-config";
import { toggleSidebar } from "./preferences";

type Props = {
  mode: Mode;
  client: Client;
  open: boolean;
  onNavigate: () => void;
};

export function Sidebar({ mode, client, open, onNavigate }: Props) {
  const t = useT();
  const pathname = usePathname();
  const rail = useSidebar() === "rail";
  const wide = useIsWide();
  // In the collapsed rail only icons show, so links carry their label as aria-label
  // and a group title becomes a divider with the title as tooltip and aria-label.
  const collapsed = rail && wide;

  const groupTitle = (group: MenuGroup) => {
    if (group.title !== "client") return t(group.title);
    return mode === "firm" ? t("nav.group.openClient", { client: client.short }) : client.short;
  };

  return (
    <aside id="sidebar" className={`shell-side ${open ? "shell-open" : ""}`} aria-label={t("shell.sidebar")}>
      <div className="shell-brand">
        <LogoMark />
        <span className="shell-brand-name">{t("app.name")}</span>
        <button
          type="button"
          className="shell-pin"
          aria-pressed={!rail}
          aria-label={t("sidebar.pin")}
          title={t("sidebar.pinHint")}
          onClick={toggleSidebar}
        >
          <Icon name="pin" />
        </button>
      </div>

      <nav className="shell-nav" aria-label={t("shell.pages")}>
        {MENUS[mode].map((group) => {
          const title = groupTitle(group);
          return (
            <Fragment key={group.title}>
              <div
                className="shell-group"
                role={collapsed ? "separator" : undefined}
                aria-label={collapsed ? title : undefined}
                title={collapsed ? title : undefined}
              >
                {mode === "firm" && group.title === "client" && <span className="shell-dot" style={{ backgroundColor: client.color }} />}
                <span className="shell-group-text">{title}</span>
              </div>
              {group.items.map((section) => {
                const label = t(SECTIONS[section].label);
                return (
                  <Link
                    key={section}
                    href={`/${section}`}
                    className="shell-link"
                    aria-current={pathname === `/${section}` ? "page" : undefined}
                    aria-label={collapsed ? label : undefined}
                    onClick={onNavigate}
                  >
                    <Icon name={SECTIONS[section].icon} />
                    <span className="shell-label">{label}</span>
                  </Link>
                );
              })}
            </Fragment>
          );
        })}
      </nav>

      <UserButton mode={mode} collapsed={collapsed} onNavigate={onNavigate} />
    </aside>
  );
}

// The signed-in user. In firm and business mode it opens Cilësimet, which has no menu item.
function UserButton({ mode, collapsed, onNavigate }: { mode: Mode; collapsed: boolean; onNavigate: () => void }) {
  const t = useT();
  const pathname = usePathname();
  const user = USERS[mode];
  const content = (
    <>
      <span className="shell-avatar" aria-hidden="true">
        {user.initials}
      </span>
      <span className="shell-me-text">
        <span className="shell-me-name">{user.name}</span>
        <span className="shell-me-role">{t(user.role)}</span>
      </span>
    </>
  );

  if (!HAS_SETTINGS.includes(mode)) return <div className="shell-me">{content}</div>;
  return (
    <Link
      href="/settings"
      className="shell-me"
      aria-current={pathname === "/settings" ? "page" : undefined}
      aria-label={collapsed ? t("user.openSettings", { name: user.name }) : undefined}
      title={t("nav.settings")}
      onClick={onNavigate}
    >
      {content}
    </Link>
  );
}
