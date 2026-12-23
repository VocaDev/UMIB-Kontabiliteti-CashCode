"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type MouseEventHandler } from "react";
import type { Client } from "./client";
import { helpHref } from "./help";
import { useIsWide, useSidebar } from "./hooks";
import { useT } from "./i18n";
import { Icon, LogoMark, type IconName } from "./icons";
import type { MessageKey } from "./messages";
import {
  HAS_SETTINGS,
  MENUS,
  SECTIONS,
  menuBadge,
  menuNode,
  sectionFromPath,
  submenuOf,
  type Badge,
  type Badges,
  type MenuGroup,
  type MenuNode,
  type Mode,
  type Section,
} from "./nav-config";
import { toggleSidebar } from "./preferences";

export type ShellUser = { name: string; initials: string; role: MessageKey };

type Props = {
  user?: ShellUser | null;
  badges?: Badges;
  mode: Mode;
  client: Client | null;
  open: boolean;
  onNavigate: () => void;
};

const subId = (href: Section) => `shell-sub-${href}`;

export function Sidebar({ mode, client, open, onNavigate, user = null, badges = {} }: Props) {
  const t = useT();
  const pathname = usePathname();
  const section = sectionFromPath(pathname);
  const rail = useSidebar() === "rail";
  const wide = useIsWide();
  // In the collapsed rail only icons show, so links carry their label as aria-label
  // and a group title becomes a divider with the title as tooltip and aria-label.
  const collapsed = rail && wide;
  // An opened branch stays open on the pages outside every branch; a page inside one opens its own.
  // Hover is temporary; a flyout opened from the keyboard stays open until Escape.
  type Choice = { mode: Mode; submenu: Section | null; at?: Section | null };
  const [chosen, setChosen] = useState<Choice | null>(null);
  const [hovered, setHovered] = useState<Choice | null>(null);
  const [keyboard, setKeyboard] = useState<Choice | null>(null);
  const locked = keyboard?.mode === mode ? keyboard.submenu : null;
  const ownBranch = submenuOf(mode, section);
  const selected = chosen?.mode === mode && (chosen.at === section || !ownBranch) ? chosen.submenu : ownBranch;
  const submenu = collapsed ? locked ?? (hovered?.mode === mode ? hovered.submenu : null) : selected;
  const flyout = collapsed ? submenu : null;
  const flyoutRef = useRef<HTMLUListElement>(null);

  // The flyout sits beside its main item and stays inside the window.
  useLayoutEffect(() => {
    const panel = flyoutRef.current;
    if (!flyout || !panel?.parentElement) return;
    const position = () => {
      const row = panel.parentElement?.getBoundingClientRect();
      if (row) panel.style.top = Math.max(8, Math.min(row.top - 6, window.innerHeight - panel.offsetHeight - 8)) + "px";
    };
    position();
    window.addEventListener("resize", position);
    document.addEventListener("scroll", position, true);
    return () => { window.removeEventListener("resize", position); document.removeEventListener("scroll", position, true); };
  }, [flyout]);

  useEffect(() => {
    if (!flyout) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setKeyboard(null); setHovered(null);
      document.querySelector<HTMLElement>('[aria-controls="' + subId(flyout) + '"]')?.focus();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [flyout]);

  const groupTitle = (group: MenuGroup) => {
    if (group.title !== "client") return t(group.title);
    if (mode !== "firm") return client?.short ?? "";
    return client ? t("nav.group.openClient", { client: client.short }) : t("nav.group.noClient");
  };

  const goTo = () => onNavigate();

  const branch = (node: MenuNode) => {
    const label = t(node.label);
    const isOpen = submenu === node.href;
    return (
      // Not onMouseEnter: React loses it when the element the mouse came from has just left the page.
      <div key={node.href} className="shell-branch" onMouseOver={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        if (collapsed && !locked) setHovered({ mode, submenu: node.href });
      }}>
        <MenuLink
          href={node.href}
          label={label}
          icon={node.icon}
          // In the rail the pages are in a flyout, so their badges stay added up on the main item.
          badge={menuBadge(node, badges, isOpen && !collapsed)}
          current={node.page !== null && node.page === section}
          within={section !== null && node.sub.includes(section)}
          collapsed={collapsed}
          onClick={() => { setChosen({ mode, submenu: node.href, at: section }); goTo(); }}
        />
        <button
          type="button"
          className="shell-fold"
          aria-expanded={isOpen}
          aria-controls={subId(node.href)}
          aria-label={t("nav.submenu", { page: label })}
          onClick={(event) => {
            setChosen({ mode, submenu: isOpen && !collapsed ? null : node.href, at: section });
            if (collapsed) {
              if (event.detail === 0) setKeyboard({ mode, submenu: locked === node.href ? null : node.href });
              else if (!locked) setHovered({ mode, submenu: isOpen ? null : node.href });
            }
          }}
        >
          <Icon name="chevronDown" />
        </button>
        <ul
          ref={collapsed && isOpen ? flyoutRef : undefined}
          id={subId(node.href)}
          className={`shell-sub ${collapsed ? "shell-fly" : ""}`}
          aria-label={label}
          hidden={!isOpen}
        >
          {node.sub.map((page) => (
            <li key={page}>
              <MenuLink
                href={page}
                label={t(SECTIONS[page].label)}
                badge={badges[page] || null}
                current={page === section}
                onClick={(event) => {
                  // The flyout closes behind the chosen page, so the focus moves to its main item instead of being lost.
                  setChosen({ mode, submenu: node.href, at: section });
                  if (collapsed && !locked) setHovered(null);
                  if (collapsed) event.currentTarget.closest(".shell-branch")?.querySelector("a")?.focus();
                  goTo();
                }}
              />
            </li>
          ))}
        </ul>
      </div>
    );
  };

  return (
    <aside
      id="sidebar"
      className={`shell-side ${open ? "shell-open" : ""}`}
      aria-label={t("shell.sidebar")}
      data-flyout-open={!!flyout}
      onMouseLeave={() => setHovered(null)}
    >
      <div className="shell-brand">
        <LogoMark />
        <span className="shell-brand-name">{t("app.name")}</span>
        <button
          type="button"
          className="shell-pin"
          aria-pressed={!rail}
          aria-label={t(rail ? "sidebar.pin" : "sidebar.unpin")}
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
                {client && mode === "firm" && group.title === "client" && <span className="shell-dot" style={{ backgroundColor: client.color }} />}
                <span className="shell-group-text">{title}</span>
              </div>
              {group.items.map((item) => {
                const node = menuNode(item);
                if (node.sub.length > 0) return branch(node);
                return (
                  <MenuLink
                    key={node.href}
                    href={node.href}
                    label={t(node.label)}
                    icon={node.icon}
                    badge={menuBadge(node, badges, false)}
                    current={node.href === section}
                    collapsed={collapsed}
                    onClick={goTo}
                  />
                );
              })}
            </Fragment>
          );
        })}
      </nav>

      {/* Opens the guide for this page in a tab of its own, so nothing typed here is lost. */}
      <a href={helpHref(section)} target="_blank" rel="noopener" className="shell-help" aria-label={collapsed ? t("site.nav.help") : undefined}>
        <Icon name="help" />
        <span className="shell-label">{t("site.nav.help")}</span>
      </a>

      <UserButton user={user} mode={mode} collapsed={collapsed} onNavigate={onNavigate} />
    </aside>
  );
}

type MenuLinkProps = {
  href: Section;
  label: string;
  // A page in a submenu has no icon.
  icon?: IconName;
  badge: Badge | null;
  current: boolean;
  // The main item of the current page: marked as the place the user is in, not as the page.
  within?: boolean;
  collapsed?: boolean;
  onClick: MouseEventHandler<HTMLAnchorElement>;
};

// A page in the menu, with its badge. In the collapsed rail the label and the badge
// are not on screen, so together they become the link's accessible name.
function MenuLink({ href, label, icon, badge, current, within = false, collapsed = false, onClick }: MenuLinkProps) {
  const t = useT();
  const badgeText = badge === "today" ? t("nav.badge.today") : badge;
  return (
    <Link
      href={`/${href}`}
      className={`shell-link ${within ? "shell-link-within" : ""}`}
      aria-current={current ? "page" : undefined}
      aria-label={collapsed ? (badge === null ? label : `${label}, ${badgeText}`) : undefined}
      onClick={onClick}
    >
      {icon && <Icon name={icon} />}
      <span className="shell-label">{label}</span>
      {badge !== null && <span className={`shell-badge ${badge === "today" ? "shell-badge-bad" : ""}`}>{badgeText}</span>}
    </Link>
  );
}

// The signed-in user. In firm and business mode it opens Cilësimet, which has no menu item.
function UserButton({ mode, collapsed, onNavigate, user }: { mode: Mode; collapsed: boolean; onNavigate: () => void; user: ShellUser | null }) {
  const t = useT();
  const pathname = usePathname();
  if (!user) return null;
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
