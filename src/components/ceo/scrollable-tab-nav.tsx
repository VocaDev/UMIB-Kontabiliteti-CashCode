"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** The tab row scrolls sideways on a phone: on load, bring the current tab into view. */
export function ScrollableTabNav({ label, children }: { label: string; children: ReactNode }) {
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const nav = navRef.current;
    const link = nav?.querySelector("a[aria-current]");
    if (!nav || !link) return;
    const row = nav.getBoundingClientRect();
    const tab = link.getBoundingClientRect();
    // Centre a clipped tab by scrolling the row only: scrollIntoView would also move the page.
    if (tab.left < row.left || tab.right > row.right) nav.scrollBy({ left: (tab.left + tab.right - row.left - row.right) / 2 });
  }, []);

  return (
    <nav ref={navRef} aria-label={label}
      className="min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {children}
    </nav>
  );
}
