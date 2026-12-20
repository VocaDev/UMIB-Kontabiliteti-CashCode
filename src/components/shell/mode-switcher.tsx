"use client";

import { usePopover } from "./hooks";
import { useT } from "./i18n";
import { MODE_LABELS, MODES, type Mode } from "./nav-config";

// Temporary: switches between the four user modes so every menu can be checked.
// TODO(#66): remove after auth. The mode will come from profiles.account_type and the user's role.
// Only a platform admin is offered the admin mode (#243).
export function ModeSwitcher({ mode, platformAdmin, onChange }: { mode: Mode; platformAdmin: boolean; onChange: (mode: Mode) => void }) {
  const t = useT();
  const { open, toggle, close, buttonRef, panelRef } = usePopover<HTMLDivElement>();

  return (
    <div className="shell-mode-switch">
      <div className="shell-pop-wrap">
        <button
          ref={buttonRef}
          type="button"
          className="shell-mode-button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={toggle}
        >
          <span className="shell-temporary">{t("mode.temporary")}</span>
          <span className="shell-mode-text">{t("mode.viewAs", { mode: t(MODE_LABELS[mode]) })}</span>
        </button>
        {open && (
          <div ref={panelRef} className="shell-pop shell-pop-up" role="dialog" aria-label={t("mode.heading")}>
            <div className="shell-pop-heading">{t("mode.heading")}</div>
            {MODES.filter((m) => m !== "admin" || platformAdmin).map((m) => (
              <button
                key={m}
                type="button"
                className="shell-item"
                aria-current={m === mode ? "true" : undefined}
                onClick={() => {
                  close();
                  onChange(m);
                }}
              >
                {t(MODE_LABELS[m])}
              </button>
            ))}
            <div className="shell-sep" />
            <p className="shell-pop-note">{t("mode.note")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
