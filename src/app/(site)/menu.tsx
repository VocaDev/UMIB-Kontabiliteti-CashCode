"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { SiteIcon } from "./ui-icon";

/** The phone menu. It opens without JavaScript; with it, a chosen link, Escape or a tap outside closes it. */
export function SiteMenu({ label, children }: { label: string; children: ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function close(event: Event) {
      const details = menu.current;
      if (!details?.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        details.querySelector("summary")?.focus();
      } else if (details.contains(event.target as Node) && !(event.target as Element).closest("a")) return;
      details.open = false;
    }
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  return (
    <details className="site-menu" ref={menu}>
      <summary aria-label={label}><SiteIcon name="menu" /></summary>
      <div className="site-menu-panel">{children}</div>
    </details>
  );
}
