"use client";

// One posted entry of Regjistrimet: a line of the table that opens to its accounts. A link to the entry
// (#entry-…, from an invoice, a warning or a Storno) opens it, so the reader lands on the whole entry.
import { useEffect, useRef, type ReactNode } from "react";

export function JournalRow({ id, columns, summary, aside, under, children }: {
  id: string; columns: string; summary: ReactNode;
  /** "Storno": beside the line, and on a phone under the entry once it is open. */
  aside: ReactNode;
  /** What this entry reverses, or what reversed it. */
  under: ReactNode;
  children: ReactNode;
}) {
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const openLinked = () => {
      if (details.current && window.location.hash === `#${id}`) details.current.open = true;
    };
    openLinked();
    window.addEventListener("hashchange", openLinked);
    return () => window.removeEventListener("hashchange", openLinked);
  }, [id]);
  return (
    <li id={id} className="group/row relative scroll-mt-20 text-sm target:bg-soft">
      <details ref={details} className="group">
        <summary className={`flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-0.5 py-2 pl-9 pr-4 hover:bg-hover focus-visible:-outline-offset-2 lg:grid lg:py-1.5 [&::-webkit-details-marker]:hidden ${columns}`}>
          <svg aria-hidden viewBox="0 0 16 16" className="absolute left-3 top-3.5 h-4 w-4 text-ink-3 transition-transform group-open:rotate-90 motion-reduce:transition-none lg:top-4">
            <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {summary}
        </summary>
        <div className="px-4 pb-3 pt-1 sm:pl-10">{children}</div>
      </details>
      {under}
      {aside && <div className="hidden px-4 pb-2.5 pl-6 empty:hidden! group-has-[details[open]]/row:block lg:absolute lg:block lg:right-4 lg:top-1.5 lg:p-0">{aside}</div>}
    </li>
  );
}
