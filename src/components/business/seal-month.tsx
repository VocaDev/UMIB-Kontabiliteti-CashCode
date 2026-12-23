"use client";

// "Vulos muajin" (#178): the button with its confirm dialog and the required reason. A disabled button
// says why. The server action calls seal_period as the signed-in user, which checks everything again.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { sealMonth, sealMonthsBeforeStart } from "../../modules/periods/actions";
import { SEAL_ERROR_KEYS } from "../../modules/periods/errors";
import { useT } from "../shell/i18n";
import { Button } from "../ui";
import { ReasonDialog } from "./reason-dialog";

export function SealMonth({ periodId, month, ready, canSeal, december }: {
  periodId: string; month: string; ready: boolean; canSeal: boolean;
  /** December is sealed only by the year close, with the closing entry in it (KX026). */
  december: boolean;
}) {
  const t = useT();
  const blocked = !canSeal ? "period.seal.noRole" : december ? SEAL_ERROR_KEYS.KX026 : !ready ? "period.seal.notReady" : null;
  if (blocked) {
    return <Button variant="primary" disabledReason={t(blocked)}>{t("period.seal.button")}</Button>;
  }
  return (
    <ReasonDialog variant="primary" button={t("period.seal.button")} title={t("period.seal.title", { month })}
      hint={t("period.seal.reasonHint")} missing={t("period.seal.reasonRequired")}
      confirm={t("period.seal.confirm")} saving={t("period.seal.saving")}
      submit={async (reason) => {
        const result = await sealMonth({ periodId, reason });
        return result.ok ? null : SEAL_ERROR_KEYS[result.code];
      }}>
      <p className="text-sm text-ink-2">{t("period.seal.explain")}</p>
    </ReasonDialog>
  );
}

/** Seals the empty months before the company started, all with one reason, so nobody does it month by month. */
export function SealMonthsBeforeStart({ periodId, count, first, last }: { periodId: string; count: number; first: string; last: string }) {
  const t = useT();
  return (
    <ReasonDialog variant="soft" button={t("period.sealStart.button", { count })} title={t("period.sealStart.title", { first, last })}
      hint={t("period.sealStart.reasonHint")} missing={t("period.seal.reasonRequired")}
      confirm={t("period.sealStart.confirm")} saving={t("period.seal.saving")}
      submit={async (reason) => {
        const result = await sealMonthsBeforeStart({ periodId, reason });
        return result.ok ? null : SEAL_ERROR_KEYS[result.code];
      }}>
      <p className="text-sm text-ink-2">{t("period.sealStart.explain")}</p>
    </ReasonDialog>
  );
}
