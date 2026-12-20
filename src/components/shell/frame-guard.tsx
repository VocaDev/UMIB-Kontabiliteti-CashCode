"use client";

// Two tabs, one cookie (#386): the frame's side of src/lib/frame-guard.ts. The frame reloads itself when
// another tab has opened another company, and every server action it sends names the company it shows.
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { FRAME_HEADER, companyCookie, documentCookies, frameHeader, frameIsStale, type Frame } from "@/lib/frame-guard";
import { Button } from "@/components/ui";
import { useT } from "./i18n";
import { MODE_COOKIE, writeCookie } from "./preferences";

const snapshot = (frame: Frame, cookie: (name: string) => string | undefined) =>
  `${cookie(MODE_COOKIE) ?? ""}|${cookie(companyCookie(frame.mode) ?? "") ?? ""}`;

function isServerAction(input: RequestInfo | URL, init?: RequestInit) {
  if (new Headers(init?.headers).has("next-action")) return true;
  return input instanceof Request && input.headers.has("next-action");
}

/** Keeps the frame and the open company together; returns whether a write was just refused. */
export function useFrameGuard(frame: Frame) {
  const router = useRouter();
  const pathname = usePathname();
  // The refusal belongs to the frame it was shown in: another company in the frame clears it.
  const key = frameHeader(frame);
  const [refusedIn, setRefusedIn] = useState<string | null>(null);
  const refused = refusedIn === key;
  const current = useRef(frame);
  // The cookies this tab already reloaded for. If they still disagree after the reload, the server
  // doesn't accept them (a company the user left, say): the frame's own company is written back.
  const reloadedFor = useRef<string | null>(null);

  useEffect(() => {
    current.current = { mode: frame.mode, companyId: frame.companyId };
  }, [frame.mode, frame.companyId]);

  /** True while the cookies point at another company than the frame shows. */
  const stale = useCallback(() => {
    const shown = current.current;
    const cookie = documentCookies(document.cookie);
    if (!frameIsStale(shown, cookie)) return false;
    if (snapshot(shown, cookie) !== reloadedFor.current) return true;
    writeCookie(MODE_COOKIE, shown.mode);
    const name = companyCookie(shown.mode);
    if (name && shown.companyId) writeCookie(name, shown.companyId);
    return false;
  }, []);

  const refresh = useCallback(() => {
    reloadedFor.current = snapshot(current.current, documentCookies(document.cookie));
    router.refresh();
  }, [router]);
  const reload = () => {
    setRefusedIn(null);
    refresh();
  };

  // Back to this tab, or on to another page: reload the frame when another tab changed the company.
  useEffect(() => {
    if (stale()) refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible" && stale()) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [pathname, stale, refresh]);

  // Every server action names the frame's company. One sent while the frame is stale isn't sent at all:
  // nothing is saved, the form keeps what was typed, and the frame says why.
  useEffect(() => {
    const original = window.fetch;
    window.fetch = (input, init) => {
      if (!isServerAction(input, init)) return original(input, init);
      if (stale()) {
        setRefusedIn(frameHeader(current.current));
        return Promise.reject(new TypeError("The tab shows another company than the one open now"));
      }
      const headers = new Headers(init?.headers);
      headers.set(FRAME_HEADER, frameHeader(current.current));
      return original(input, { ...init, headers });
    };
    return () => {
      window.fetch = original;
    };
  }, [stale]);

  return { refused, reload };
}

/** The frame's message when a write was refused because another tab opened another company. */
export function OtherTabNotice({ onReload }: { onReload: () => void }) {
  const t = useT();
  return (
    <div role="alert" className="mb-6 flex flex-wrap items-center gap-3 rounded-(--r-lg) border border-rule p-4 text-sm text-bad">
      <p className="min-w-0 flex-1 basis-64">{t("shell.otherTab")}</p>
      <Button onClick={onReload}>{t("shell.otherTab.reload")}</Button>
    </div>
  );
}
