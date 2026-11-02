"use client";

import { usePopover } from "./hooks";
import { useT } from "./i18n";
import { MODE_LABELS, MODES, type Mode } from "./nav-config";

// Temporary: switches between the three user modes so every menu can be checked.
// It goes away when sign-in decides the mode.
export function ModeSwitcher({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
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
          {t("mode.viewAs", { mode: t(MODE_LABELS[mode]) })}
        </button>
        {open && (
          <div ref={panelRef} className="shell-pop shell-pop-up" role="dialog" aria-label={t("mode.heading")}>
            <div className="shell-pop-heading">{t("mode.heading")}</div>
            {MODES.map((m) => (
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
