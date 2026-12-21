"use client";

// The short confirmation after "Po" ("U regjistrua: …", #389). The card itself leaves the list with the refresh, so
// the text lives here, outside the list. The next answer replaces it, and another page starts without it.
import { useEffect, useSyncExternalStore } from "react";

let current = "";
const listeners = new Set<() => void>();

/** Shows the text on the page's DraftNotice. An empty text takes the last one away. */
export function announce(text: string) {
  current = text;
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function DraftNotice() {
  const text = useSyncExternalStore(subscribe, () => current, () => "");
  // Forgotten once no DraftNotice is left. A moment later, as Për miratim's opened draft swaps one for another after "Po".
  useEffect(() => () => void setTimeout(() => { if (!listeners.size) current = ""; }, 0), []);
  return (
    <p role="status" className={text ? "mb-4 rounded-(--r-lg) bg-ok-bg px-4 py-3 text-sm font-medium text-ok wrap-anywhere" : undefined}>
      {text}
    </p>
  );
}
