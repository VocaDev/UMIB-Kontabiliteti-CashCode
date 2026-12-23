"use client";

// The VAT return of a month in four steps on Muaji (#182) and on TVSH dhe librat (#236): check the books, download them for EDI,
// file on ATK's site, then save the EDI confirmation number (file_vat_return, #186).
// The buttons are outlined: the one filled primary on Muaji is "Vulos muajin".
// Only the next step has a button. Steps 2 and 3 happen outside Kontix, so the screen moves
// through them on the owner's word; the database checks everything again at step 4.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { toCents } from "../../lib/money";
import { fileVatReturn } from "../../modules/vat/actions";
import { currentStep, EDI_REF_MAX, FILING_ERROR_KEYS, firstStep, nonZero, type VatPreview, type VatStep } from "../../modules/vat/return";
import { useT } from "../shell/i18n";
import { Button, StatusTag, TextField, formatDate, formatMoney } from "../ui";
import { SupplierNui } from "./supplier-nui";

/** "c10a" → "10a", "k1" → "K1": the box numbers of ATK's form. */
const boxName = (key: string) => (key.startsWith("c") ? key.slice(1) : key.toUpperCase());

export function VatFiling({ preview, canFile, exports }: {
  preview: VatPreview;
  /** file_vat_return is for admins and accountants. */
  canFile: boolean;
  /** The download links of the two books (step 2), drawn by the server. */
  exports: ReactNode;
}) {
  const t = useT();
  const router = useRouter();
  const [reached, setStep] = useState<VatStep>(() => firstStep(preview));
  const step = currentStep(preview, reached);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const filed = step === "filed";
  const done = (n: number) => filed || (typeof step === "number" && step > n);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ediRef = new FormData(event.currentTarget).get("ediRef");
    start(async () => {
      const result = await fileVatReturn({ periodId: preview.periodId, ediRef }).catch(() => ({ ok: false as const, code: "failed" as const }));
      setError(result.ok ? null : t(FILING_ERROR_KEYS[result.code]));
      // Also after a refusal: a problem or the filing itself may be newer than the page.
      router.refresh();
    });
  }

  const tag = (n: number) => (
    <StatusTag tone={done(n) ? "ok" : step === n ? "warn" : "neutral"}>
      {t(done(n) ? "business.vat.stepDone" : step === n ? "business.vat.stepNext" : "business.vat.later")}
    </StatusTag>
  );
  const head = (n: 1 | 2 | 3 | 4) => (
    <div className="flex items-start justify-between gap-3">
      <span className="font-medium">{n}. {t(`business.vat.step${n}`)}</span>
      {tag(n)}
    </div>
  );

  return (
    <>
      <ol className="divide-y divide-rule rounded-(--r-lg) border border-rule-2">
        <li className="p-4">
          {head(1)}
          <p className="text-sm text-ink-2">{t("business.vat.step1Help")}</p>
          {preview.problems.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {preview.problems.map((p, i) => (
                <li key={`${p.entryId}-${p.problem}`}>
                  {p.partnerName ? (
                    <>
                      {t("business.vat.problem.nui", { partner: p.partnerName, document: p.documentNo, date: formatDate(p.entryDate) })}{" "}
                      {/* One field per supplier, at its first document. Only an admin or an accountant may save it. */}
                      {!canFile ? <Link href="/partners" className="font-medium text-link underline">{t("business.vat.problem.fix")}</Link>
                        : preview.problems.findIndex((other) => other.partnerName === p.partnerName) === i
                          && <SupplierNui entryId={p.entryId} partner={p.partnerName} />}
                    </>
                  ) : (
                    <>
                      {t(p.problem === "missing_vat_code" ? "business.vat.problem.noCode" : "business.vat.problem.noPartner", { document: p.documentNo, date: formatDate(p.entryDate) })}{" "}
                      {t(!canFile ? "business.vat.problem.askAccountant" : p.problem === "missing_vat_code" ? "business.vat.problem.codeFix" : "business.vat.problem.partnerFix")}{" "}
                      {/* The journal shows the month that is open here, so the entry is on the page. */}
                      <Link href={`/journal#entry-${p.entryId}`} className="font-medium text-link underline">{t("business.vat.problem.open")}</Link>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {!filed && !preview.monthEnded && <p className="mt-2 text-sm text-ink-2">{t("business.vat.notEnded")}</p>}
        </li>

        <li className="p-4">
          {head(2)}
          <p className="text-sm text-ink-2">{t("business.vat.step2Help")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {exports}
            {step === 2 && <Button onClick={() => setStep(3)}>{t("business.vat.downloaded")}</Button>}
          </div>
        </li>

        <li className="p-4">
          {head(3)}
          <p className="text-sm text-ink-2">{t("business.vat.step3Help")}</p>
          {step === 3 && <div className="mt-2"><Button onClick={() => setStep(4)}>{t("business.vat.submitted")}</Button></div>}
        </li>

        <li className="p-4">
          {head(4)}
          {filed ? (
            <p className="text-sm">
              {t("business.vat.filed", { ref: preview.ediRef ?? "", date: preview.filedAt ? formatDate(preview.filedAt.slice(0, 10)) : "" })}
              {canFile && toCents(preview.toPay) > BigInt(0) && <>
                {" "}<Link href="/journal/new?vat=payment" className="font-medium text-link underline">{t("business.vat.recordPayment")}</Link>
              </>}
            </p>
          ) : (
            <>
              <p className="text-sm text-ink-2">{t("business.vat.step4Help")}</p>
              {step === 4 && (canFile ? (
                <form onSubmit={submit} className="mt-2 flex max-w-md flex-col gap-3">
                  <TextField name="ediRef" required maxLength={EDI_REF_MAX} autoComplete="off" label={t("business.vat.ediRef")} hint={t("business.vat.ediRefHint")} />
                  {error && <p role="alert" className="text-sm text-bad">{error}</p>}
                  <div><Button type="submit" disabled={pending}>{t(pending ? "business.vat.saving" : "business.vat.save")}</Button></div>
                </form>
              ) : <p className="mt-2 text-sm text-ink-2">{t("business.vat.noRole")}</p>)}
            </>
          )}
        </li>
      </ol>

      <details className="mt-3 text-sm">
        <summary className="w-fit cursor-pointer font-medium text-link">{t("business.vat.boxes")}</summary>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 rounded-(--r) bg-info-bg p-3 text-ink-2">
          {(["sales", "purchases"] as const).flatMap((book) => nonZero(preview[book]).map(([key, value]) => (
            // Both books have a K1, so the book is part of the key and of the label.
            <div key={`${book}-${key}`} className="contents">
              <dt>{t(`business.vat.box.${book}`, { box: boxName(key) })}</dt>
              <dd className="text-right tabular-nums">{formatMoney(value)} €</dd>
            </div>
          )))}
        </dl>
      </details>
    </>
  );
}
