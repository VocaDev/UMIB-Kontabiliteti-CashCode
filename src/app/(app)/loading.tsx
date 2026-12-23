"use client";

import { useT } from "@/components/shell/i18n";

// Shown inside the app frame while a page loads (notes/product-spec.md, section 9).
// The grey blocks follow the usual page: a title, a short line, then a list.
export default function Loading() {
  const t = useT();
  return (
    <div aria-busy="true">
      <p role="status" className="sr-only">
        {t("state.loading")}
      </p>
      <div aria-hidden className="animate-pulse">
        <div className="h-7 w-48 max-w-full rounded bg-soft-2" />
        <div className="mt-2 h-4 w-80 max-w-full rounded bg-soft" />
        <div className="mt-5 flex flex-col">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex items-center gap-4 border-b border-rule py-3.5">
              <div className="h-4 flex-1 rounded bg-soft" />
              <div className="h-4 w-20 rounded bg-soft" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
