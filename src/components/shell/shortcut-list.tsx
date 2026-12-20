"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useT } from "./i18n";
import { SECTIONS, type Mode } from "./nav-config";
import { blockedShortcut, destinations } from "./shortcuts";
import { toggleSidebar } from "./preferences";

export function ShortcutList({ mode, drawerOpen }: { mode: Mode; drawerOpen: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const t = useT();

  useEffect(() => {
    let pendingUntil = 0;
    const pages = new Map(destinations(mode));
    function handle(event: KeyboardEvent) {
      const pending = performance.now() < pendingUntil;
      pendingUntil = 0;
      if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey || drawerOpen ||
        blockedShortcut(event.target instanceof Element ? event.target : null,
          !!document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"]'))) return;
      const key = event.key.toLowerCase();
      if (event.ctrlKey || event.metaKey) {
        if (event.shiftKey && key === "k" && mode === "firm") {
          event.preventDefault();
          document.querySelector<HTMLButtonElement>("#firm-client-switcher")?.click();
        } else if (!event.shiftKey && key === "\\") {
          event.preventDefault();
          toggleSidebar();
        }
      } else if (key === "?") {
        event.preventDefault();
        dialog.current?.showModal();
      } else if (key === "g") {
        pendingUntil = performance.now() + 1200;
      } else if (pending && pages.has(key)) {
        event.preventDefault();
        router.push("/" + pages.get(key));
      }
    }
    document.addEventListener("keydown", handle);
    return () => document.removeEventListener("keydown", handle);
  }, [mode, router, drawerOpen]);

  const rows = [
    ["?", t("shortcuts.title")], ["Ctrl K", t("search.open")], ["Ctrl \\", t("shortcuts.sidebar")],
    ...(mode === "firm" ? [["Ctrl Shift K", t("client.switch")]] : []),
    ...destinations(mode).map(([key, page]) => ["G " + key.toUpperCase(), t(SECTIONS[page].label)]),
  ];
  return (
    <dialog ref={dialog} aria-labelledby="key-title"
      className="m-auto max-h-[85dvh] w-[min(26rem,92vw)] rounded-(--r-lg) bg-bg p-5 text-ink backdrop:bg-black/40">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="key-title" className="font-semibold">{t("shortcuts.title")}</h2>
        <button type="button" className="rounded-(--r) border border-rule px-3 py-2" onClick={() => dialog.current?.close()}>
          {t("shortcuts.close")} <kbd>Esc</kbd>
        </button>
      </div>
      <dl className="divide-y divide-rule">
        {rows.map(([key, title]) => (
          <div key={key} className="flex justify-between gap-4 py-2 text-sm">
            <dt>{title}</dt><dd><kbd>{key}</kbd></dd>
          </div>
        ))}
      </dl>
    </dialog>
  );
}
