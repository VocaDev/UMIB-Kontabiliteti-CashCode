"use client";

// "Rihap muajin" (#352), next to the seal: the admin's button with a required reason, the request that waits
// for the accountant who sealed the month, and that accountant's approval. `state` comes from
// getReopenState, so any page that has a company and a month can show it (Muaji, and Periudhat in #236).
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { approveReopen, reopenMonth } from "../../modules/periods/actions";
import { REOPEN_ERROR_KEYS } from "../../modules/periods/errors";
import type { ReopenState } from "../../modules/periods/reopen";
import { useT } from "../shell/i18n";
import type { MessageKey } from "../shell/messages";
import { Button } from "../ui";
import { ReasonDialog } from "./reason-dialog";

export function ReopenMonth({ periodId, month, state, laterMonth }: {
  periodId: string; month: string; state: ReopenState;
  /** The name of state.laterSealed, when there is one. */
  laterMonth?: string;
}) {
  const t = useT();
  if (state.kind === "hidden") return null;
  if (state.kind === "yearClosed") return <p className="mt-3 text-sm text-ink-2">{t(REOPEN_ERROR_KEYS.KX025)}</p>;
  if (state.kind === "waiting") return <p className="mt-3 text-sm wrap-anywhere text-ink-2">{t("period.reopen.waiting", { reason: state.reason })}</p>;
  if (state.kind === "approve") return <ApproveReopen key={state.requestId} requestId={state.requestId} reason={state.reason} />;
  if (laterMonth) {
    return <div className="mt-3"><Button disabledReason={t("period.reopen.laterSealed", { month: laterMonth })}>{t("period.reopen.button")}</Button></div>;
  }
  return (
    <div className="mt-3">
      <ReasonDialog variant="soft" button={t("period.reopen.button")} title={t("period.reopen.title", { month })}
        hint={t("period.reopen.reasonHint")} missing={t("period.reopen.reasonRequired")}
        confirm={t(state.needsApproval ? "period.reopen.request" : "period.reopen.confirm")} saving={t("period.reopen.saving")}
        submit={async (reason) => {
          const result = await reopenMonth({ periodId, reason });
          return result.ok ? null : REOPEN_ERROR_KEYS[result.code];
        }}>
        {state.needsApproval && <p className="text-sm font-medium">{t("period.reopen.needsApproval")}</p>}
        <p className="text-sm text-ink-2">{t("period.reopen.explain")}</p>
      </ReasonDialog>
    </div>
  );
}

function ApproveReopen({ requestId, reason }: { requestId: string; reason: string }) {
  const t = useT();
  const router = useRouter();
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="mt-3 flex flex-col items-start gap-3">
      <p className="text-sm wrap-anywhere">{t("period.reopen.asked", { reason })}</p>
      {error && <p role="alert" className="text-sm text-bad">{t(error)}</p>}
      <Button variant="primary" disabled={pending} onClick={() => start(async () => {
        const result = await approveReopen(requestId);
        setError(result.ok ? null : REOPEN_ERROR_KEYS[result.code]);
        router.refresh();
      })}>{t(pending ? "period.reopen.saving" : "period.reopen.approve")}</Button>
    </div>
  );
}
