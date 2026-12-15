"use client";

import { useState, useTransition } from "react";
import { useT } from "@/components/shell/i18n";
import { Button } from "@/components/ui";
import type { RetryErrorCode } from "@/modules/admin";
import { retryJob } from "@/modules/admin/actions";

// "Provo përsëri". The action reads the page again, so the row then shows its new status and no button.
export function RetryButton({ jobId, describedBy }: { jobId: string; describedBy: string }) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<RetryErrorCode | null>(null);

  const retry = () => {
    setError(null);
    startTransition(async () => {
      const result = await retryJob(jobId).catch(() => ({ ok: false, code: "failed" }) as const);
      if (!result.ok) setError(result.code);
    });
  };

  return (
    <>
      <Button onClick={retry} disabled={pending} aria-describedby={describedBy}>
        {t(pending ? "admin.jobs.retrying" : "admin.jobs.retry")}
      </Button>
      {error && <p role="alert" className="mt-1 text-[13px] text-bad">{t(`admin.jobs.error.${error}`)}</p>}
    </>
  );
}
