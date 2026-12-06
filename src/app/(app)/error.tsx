"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { Button } from "@/components/ui";
import { useT } from "@/components/shell/i18n";

// Shown inside the app frame when a page fails (notes/product-spec.md, section 9).
// It never shows the error message itself, which may hold internal details. Only the
// digest, which the server log can be searched by.
export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const t = useT();

  useEffect(() => {
    console.error(error);
    // Sent only when error tracking is on (#250); the report is cleaned before it leaves.
    Sentry.captureException(error);
  }, [error]);

  return (
    <div role="alert" className="flex max-w-lg flex-col items-start gap-3">
      <h1 className="shell-title">{t("state.error.title")}</h1>
      <p className="text-ink-2">{t("state.error.body")}</p>
      <Button variant="primary" onClick={() => retry()}>
        {t("state.error.retry")}
      </Button>
      {error.digest && <p className="text-xs text-ink-3">{t("state.error.code", { code: error.digest })}</p>}
    </div>
  );
}
