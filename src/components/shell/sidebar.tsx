"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment } from "react";
import { useSidebar } from "./hooks";
import { useT } from "./i18n";
import { Icon, LogoMark } from "./icons";
import { USERS, type Client } from "./mock-data";
import { MENUS, SECTIONS, type MenuGroup, type Mode } from "./nav-config";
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
  // In the rail only icons show, so the links carry their label as aria-label.
  const rail = useSidebar() === "rail";

  const heading = (group: MenuGroup) => {
    if (group.heading === "office") return <span className="shell-group-text">{t("nav.group.office")}</span>;
    if (mode !== "firm") return <span className="shell-group-text">{client.short}</span>;
    return (
      <>
        <span className="shell-dot" style={{ backgroundColor: client.color }} />
        <span className="shell-group-text">{t("nav.group.openClient", { client: client.short })}</span>
      </>
    );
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
        {MENUS[mode].map((group) => (
          <Fragment key={group.heading}>
            <div className="shell-group">{heading(group)}</div>
            {group.items.map((section) => {
              const label = t(SECTIONS[section].label);
              return (
                <Link
                  key={section}
                  href={`/${section}`}
                  className="shell-link"
                  aria-current={pathname === `/${section}` ? "page" : undefined}
                  aria-label={rail ? label : undefined}
                  onClick={onNavigate}
                >
                  <Icon name={SECTIONS[section].icon} />
                  <span className="shell-label">{label}</span>
                </Link>
              );
            })}
          </Fragment>
        ))}
      </nav>

      <UserButton mode={mode} client={client} rail={rail} onNavigate={onNavigate} />
    </aside>
  );
}

// The signed-in user. For accountants it opens Cilësimet, which has no menu item.
function UserButton({ mode, client, rail, onNavigate }: Omit<Props, "open"> & { rail: boolean }) {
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
        <span className="shell-me-role">{t(user.role, { company: client.short })}</span>
      </span>
    </>
  );

  if (mode === "owner") return <div className="shell-me">{content}</div>;
  return (
    <Link
      href="/settings"
      className="shell-me"
      aria-current={pathname === "/settings" ? "page" : undefined}
      aria-label={rail ? t("user.openSettings", { name: user.name }) : undefined}
      title={t("nav.settings")}
      onClick={onNavigate}
    >
      {content}
    </Link>
  );
}
