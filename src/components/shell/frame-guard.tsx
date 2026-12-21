"use client";

// Two tabs, one cookie (#386): the frame's side of src/lib/frame-guard.ts. The frame reloads itself when
// another tab has opened another company, and every server action it sends names the company it shows.
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  FRAME_HEADER, companyCookie, documentCookies, frameHeader, frameIsStale, rejectedCookieFix, requestKind, staleSubmit, type Frame,
} from "@/lib/frame-guard";
import { Button } from "@/components/ui";
import { useT } from "./i18n";
import { writeCookie } from "./preferences";

/** What the layout read on the server. A new object on every server render, so the frame sees each one. */
export type ServerFrame = Frame & {
  /** The company cookie as the server saw it; it can name a company the user can't open. */
  cookie: string | null;
};

/** Keeps the frame and the open company together; returns whether a write was just refused. */
export function useFrameGuard(frame: Frame, server: ServerFrame) {
  const router = useRouter();
  const pathname = usePathname();
  // The refusal belongs to the frame it was shown in: another company in the frame clears it.
  const key = frameHeader(frame);
  const [refusedIn, setRefusedIn] = useState<string | null>(null);
  const refused = refusedIn === key;
  const current = useRef(frame);
  const [pending, startRefresh] = useTransition();
  const refreshing = useRef(false);
  // Signing out was just pressed in a stale tab: its request may go. The server still checks every other one.
  const letThrough = useRef(false);

  useEffect(() => {
    current.current = { mode: frame.mode, companyId: frame.companyId };
  }, [frame.mode, frame.companyId]);

  /** True while the cookies point at another company than the frame shows. */
  const stale = useCallback(() => {
    // A refresh may still be in flight. Never overwrite another tab's selection.
    return frameIsStale(current.current, documentCookies(document.cookie));
  }, []);

  const refresh = useCallback(() => {
    refreshing.current = true;
    startRefresh(() => router.refresh());
  }, [router]);
  useEffect(() => {
    if (!pending) refreshing.current = false;
  }, [pending]);
  const reload = () => {
    setRefusedIn(null);
    refresh();
  };

  // After every server render of the layout, and on every other page: the cookie the server refused is put
  // right first, then the frame reloads if another tab has changed the company meanwhile.
  useEffect(() => {
    const name = companyCookie(server.mode);
    const fixed = name && rejectedCookieFix(server.companyId, server.cookie, documentCookies(document.cookie)(name));
    if (name && fixed) writeCookie(name, fixed);
    if (stale()) refresh();
  }, [server, pathname, stale, refresh]);

  // Back to this tab: reload the frame when another tab changed the company.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && stale()) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [stale, refresh]);

  // Before React sees it: a form that runs an action by itself would end in the error page when it is refused.
  useEffect(() => {
    const onSubmit = (event: SubmitEvent) => {
      if (!(event.target instanceof HTMLFormElement) || !stale()) return;
      const what = staleSubmit(event.target);
      if (what === "allow") letThrough.current = true;
      if (what !== "stop") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setRefusedIn(frameHeader(current.current));
    };
    window.addEventListener("submit", onSubmit, true);
    return () => window.removeEventListener("submit", onSubmit, true);
  }, [stale]);

  useEffect(() => {
    const original = window.fetch;
    window.fetch = (input, init) => {
      const kind = requestKind(input, init);
      // Every server action names the frame's company. One sent while the frame is stale isn't sent at all:
      // nothing is saved, the form keeps what was typed, and the frame says why.
      if (kind === "action") {
        const allowed = letThrough.current;
        letThrough.current = false;
        if (stale() && !allowed) {
          setRefusedIn(frameHeader(current.current));
          return Promise.reject(new TypeError("The tab shows another company than the one open now"));
        }
        const headers = new Headers(init?.headers);
        headers.set(FRAME_HEADER, frameHeader(current.current));
        return original(input, { ...init, headers });
      }
      const response = original(input, init);
      // A link to the page that is already open reads that page again, but not the layout, and the address
      // stays the same. The frame's own refresh is a page request too, so it never asks for another one.
      if (kind === "page" && !refreshing.current && stale()) {
        response.then(() => { if (!refreshing.current && stale()) refresh(); }, () => {});
      }
      return response;
    };
    return () => {
      window.fetch = original;
    };
  }, [stale, refresh]);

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
