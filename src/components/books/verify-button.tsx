"use client";

// "Verifiko tani": asks the database to rebuild every hash of the chain and shows the answer.
import { useActionState } from "react";
import { useT } from "@/components/shell/i18n";
import type { MessageKey } from "@/components/shell/messages";
import { Button } from "@/components/ui";
import { verifyNow, type VerifyState } from "@/modules/ledger/actions";

export function VerifyButton({ companyId, count }: { companyId: string; count: number }) {
  const t = useT();
  const [state, run, pending] = useActionState<VerifyState, FormData>(verifyNow, {});
  return (
    <form action={run} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="companyId" value={companyId} />
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? t("ledger.verify.running") : t("books.verify.now")}
      </Button>
      <span role="status" aria-live="polite" className="text-sm">
        {state.checked && state.brokenAt == null && <span className="rounded-(--r) bg-ok-bg px-3 py-1.5 text-ok">{t("ledger.verify.ok", { count })}</span>}
        {state.checked && state.brokenAt != null && <span className="rounded-(--r) bg-bad-bg px-3 py-1.5 text-bad">{t("ledger.verify.broken", { seq: state.brokenAt })}</span>}
        {state.code && <span className="rounded-(--r) bg-bad-bg px-3 py-1.5 text-bad">{t(`errors.${state.code}` as MessageKey)}</span>}
      </span>
    </form>
  );
}
