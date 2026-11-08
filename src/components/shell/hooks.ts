"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { SidebarState, Theme } from "./preferences";

// Theme and sidebar state live on <html> as data-theme and data-sidebar (set before
// the first paint), so components read them from there and re-render when they change.
function subscribeToHtml(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-sidebar"] });
  return () => observer.disconnect();
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    subscribeToHtml,
    () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"),
    () => "light",
  );
}

export function useSidebar(): SidebarState {
  return useSyncExternalStore(
    subscribeToHtml,
    () => (document.documentElement.dataset.sidebar === "rail" ? "rail" : "pinned"),
    () => "pinned",
  );
}

// The pinned sidebar and the icon rail only exist from 821 px. Below that the
// sidebar is a drawer that always shows its labels.
const WIDE = "(min-width: 821px)";

function subscribeToWidth(onChange: () => void) {
  const media = matchMedia(WIDE);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function useIsWide(): boolean {
  return useSyncExternalStore(subscribeToWidth, () => matchMedia(WIDE).matches, () => true);
}

// A button that opens a panel. Opening focuses the panel's first control. Escape,
// a click outside or focus moving away closes it; Escape also returns focus to the button.
export function usePopover<T extends HTMLElement>() {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<T>(null);

  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLElement>("input, button:not(:disabled)")?.focus();

    const isInside = (target: EventTarget | null) =>
      target instanceof Node && (panelRef.current?.contains(target) || buttonRef.current?.contains(target));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Marks the key as handled, so the drawer stays open behind the popover.
      event.preventDefault();
      close();
    };
    const onOutside = (event: Event) => {
      if (!isInside(event.target)) setOpen(false);
    };

    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("focusin", onOutside);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("focusin", onOutside);
    };
  }, [open, close]);

  return { open, toggle: () => setOpen((value) => !value), close, buttonRef, panelRef };
}
