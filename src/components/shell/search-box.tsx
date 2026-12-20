"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { searchCompany } from "@/modules/tenancy/search-action";
import { group, type Group, type Hit } from "./search-results";
import { useT } from "./i18n";
import { Icon } from "./icons";
import { menuPages, SECTIONS, type Mode } from "./nav-config";
import { useOpenClient } from "./open-client";

export function SearchBox({ mode }: { mode: Mode }) {
  const router = useRouter();
  const openClient = useOpenClient();
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<{ query: string; groups: Group[]; error?: boolean }>();
  const term = query.trim().toLowerCase();
  const pages = menuPages(mode).map((page) => ({ label: t(SECTIONS[page].label), href: "/" + page }))
    .filter(({ label }) => label.toLowerCase().includes(term));
  const groups = [...(pages.length ? [group("pages", pages)] : []),
    ...(term && result?.query === term ? result.groups : [])];
  const hits = groups.flatMap((g) => g.hits);
  const active = hits[index];

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "k") return;
      if (document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"]') ||
        (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]'))) return;
      e.preventDefault();
      setOpen(true);
      input.current?.focus();
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open || !term) return;
    let current = true;
    const timer = setTimeout(() => {
      searchCompany(term).then(
        (groups) => { if (current) setResult({ query: term, groups }); },
        () => { if (current) setResult({ query: term, groups: [], error: true }); },
      );
    }, 180);
    return () => { current = false; clearTimeout(timer); };
  }, [term, open]);

  function close() {
    setOpen(false);
    setIndex(0);
    setQuery("");
    setResult(undefined);
  }

  function choose(hit: Hit) {
    close();
    input.current?.blur();
    if (hit.clientId) openClient(hit.clientId, hit.href);
    else router.push(hit.href);
  }

  return <>
    <form role="search" className={`shell-search ${open ? "shell-search-open" : ""}`}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) close(); }}
      onSubmit={(e) => { e.preventDefault(); if (active) choose(active); }}>
      <Icon name="search" />
      <input ref={input} id="shell-search" type="search" className="shell-search-input" role="combobox"
        autoComplete="off" aria-autocomplete="list" aria-expanded={open} aria-controls="search-results"
        aria-activedescendant={open && active ? "result-" + index : undefined}
        aria-label={t("search.label")} placeholder={t("search.placeholder")} value={query}
        onFocus={() => setOpen(true)}
        onChange={(e) => { setQuery(e.target.value); setIndex(0); setResult(undefined); }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            close();
            input.current?.blur();
            if (button.current?.offsetParent) button.current.focus();
          } else if (hits.length && ["ArrowUp", "ArrowDown"].includes(e.key)) {
            e.preventDefault();
            const next = (index + (e.key === "ArrowUp" ? -1 : 1) + hits.length) % hits.length;
            setIndex(next);
            document.getElementById("result-" + next)?.scrollIntoView({ block: "nearest" });
          }
        }} />
      <kbd className="shell-kbd">{t("search.shortcut")}</kbd>
      {open && <div id="search-results" className="shell-results" role="listbox" aria-label={t("search.label")}>
        {groups.map(({ kind, hits: items }) => (
          <div key={kind} role="group" aria-label={t(`search.${kind}`)}>
            <div className="shell-pop-heading">{t(`search.${kind}`)}</div>
            {items.map((hit) => (
              <div key={hit.clientId ?? hit.href} id={"result-" + hits.indexOf(hit)} role="option"
                aria-selected={active === hit} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(hit)}>
                {hit.label}
              </div>
            ))}
          </div>
        ))}
        {term && (result?.query !== term || result.error || !hits.length) &&
          <p role="status" className="p-3">{t(result?.query !== term ? "data.loading" : result.error ? "search.error" : "search.empty")}</p>}
      </div>}
    </form>
    <button ref={button} type="button" className="shell-tool shell-search-toggle" aria-label={t("search.open")}
      aria-controls="shell-search" aria-expanded={open} onMouseDown={(e) => e.preventDefault()}
      onClick={() => open ? close() : setOpen(true)}>
      <Icon name="search" />
    </button>
  </>;
}
