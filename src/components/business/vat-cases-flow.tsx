"use client";

// "TVSH: raste të veçanta" (#217), design/index.html V.bvatx: plain questions, then the case's form, then the
// entry exactly as the database built it (vat_case_preview), and only then "Po, regjistroje" (post_vat_case).
// An answer Kontix can't turn into a rule ends at "Pyetni kontabilistin" instead of a guess.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { formatMoney, MONEY_FORMAT } from "../../lib/money";
import { postVatCase, previewVatCase, type CasePreview } from "../../modules/vat-cases/actions";
import { bookPlaces, type SaleReason } from "../../modules/vat-cases/cases";
import { vatCaseErrorKey, type VatCaseErrorCode } from "../../modules/vat-cases/errors";
import type { CaseAccount } from "../../modules/vat-cases/queries";
import { useI18n } from "../shell/i18n";
import type { MessageKey } from "../shell/messages";
import { Button } from "../ui/Button";
import { Money } from "../ui/Money";
import { CaseFields, caseValues, type CaseForm, type CaseValues } from "./vat-cases-fields";

type Tab = "abroad" | "sale";
type Step = "from" | "local" | "what" | "duty" | "why" | "ask" | "form" | "preview" | "done";
const FIRST: Record<Tab, Step> = { abroad: "from", sale: "why" };
const REASONS: SaleReason[] = ["export", "servicesAbroad", "exemptCredit", "exemptNoCredit"];

/** An answer leads to the next question, to a case's form, or to "Pyetni kontabilistin" (ask). */
export type Answer = { key: MessageKey; to: Step | CaseForm; tone?: "primary" | "ghost" };
export type Question = { title: MessageKey; hint?: MessageKey; answers: Answer[]; back?: Step };
const DONT_KNOW: Answer = { key: "vatCases.dontKnow", to: "ask", tone: "ghost" };

/** The plain questions. Customs duty isn't booked here: an import with duty goes to the accountant. */
export const QUESTIONS: Partial<Record<Step, Question>> = {
  from: { title: "vatCases.q.from", hint: "vatCases.q.fromHint", answers: [
    { key: "vatCases.yes", to: "what", tone: "primary" }, { key: "vatCases.no", to: "local" }, DONT_KNOW] },
  local: { title: "vatCases.local", hint: "vatCases.localHint", answers: [], back: "from" },
  what: { title: "vatCases.q.what", hint: "vatCases.q.whatHint", answers: [
    { key: "vatCases.service", to: { kind: "service" }, tone: "primary" }, { key: "vatCases.goods", to: "duty" }, DONT_KNOW],
    back: "from" },
  duty: { title: "vatCases.q.duty", hint: "vatCases.q.dutyHint", answers: [
    { key: "vatCases.dutyNo", to: { kind: "goods" }, tone: "primary" }, { key: "vatCases.yes", to: "ask" }], back: "what" },
  why: { title: "vatCases.q.why", answers: [
    ...REASONS.map((reason): Answer => ({ key: `vatCases.reason.${reason}`, to: { kind: "sale", reason } })), DONT_KNOW] },
};

/** A question or an answer. After an answer its heading gets the focus, so a screen reader reads it. */
function Panel({ title, hint, focus, children }: { title: string; hint?: string; focus: boolean; children?: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (focus) heading.current?.focus(); }, [focus]);
  return (
    <div className="flex flex-col gap-3">
      <h3 ref={heading} tabIndex={-1} className="text-[15px] font-semibold outline-none">{title}</h3>
      {hint && <p className="text-sm text-ink-2">{hint}</p>}
      {children}
    </div>
  );
}
const Choices = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap gap-2">{children}</div>;

/** The entry, line by line, with the VAT and where the case goes in ATK's books. */
export function CaseEntry({ preview }: { preview: CasePreview }) {
  const { t, lang } = useI18n();
  const places = bookPlaces(preview.atkBox).map((p) => t(p.id ? "vatCases.preview.placeId" : "vatCases.preview.place",
    { book: t(`vatCases.book.${p.book}`), column: p.column, id: p.id ?? "" }));
  const vat = preview.vat !== "0.00";
  return (
    <>
      <p className="text-sm text-ink-2">{preview.description}</p>
      <table className="w-full table-fixed text-sm">
        <caption className="sr-only">{t("vatCases.preview.title")}</caption>
        <thead><tr className="text-xs text-ink-2">
          <th scope="col" className="w-1/2 pb-1 text-left font-medium">{t("books.account")}</th>
          <th scope="col" className="pb-1 text-right font-medium">{t("books.debit")}</th>
          <th scope="col" className="pb-1 text-right font-medium">{t("books.credit")}</th>
        </tr></thead>
        <tbody>{preview.lines.map((l, i) => (
          <tr key={i} className="border-t border-rule align-top">
            <td className="py-1 pr-2 wrap-anywhere">{l.code} {lang === "sq" ? l.nameSq : l.nameEn}</td>
            <td className="py-1 text-right"><Money value={l.debit === "0.00" ? null : l.debit} /></td>
            <td className="py-1 text-right"><Money value={l.credit === "0.00" ? null : l.credit} /></td>
          </tr>
        ))}</tbody>
      </table>
      <p className="text-sm text-ink-2">
        {vat ? t("vatCases.preview.vat", { rate: preview.rate.replace(/\.?0+$/, "").replace(".", MONEY_FORMAT.decimal), vat: formatMoney(preview.vat) })
          : t("vatCases.preview.noVat")}
        {preview.kind !== "exempt" && <> {t(`vatCases.preview.${preview.kind}`)}</>}
      </p>
      <p className="text-sm text-ink-2">{t("vatCases.preview.books", { places: places.join("; ") })}</p>
    </>
  );
}

export function VatCaseFlow({ companyId, accounts, firstDay }: { companyId: string; accounts: CaseAccount[]; firstDay: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("abroad");
  const [step, setStep] = useState<Step>("from");
  const [askBack, setAskBack] = useState<Step>("from");
  const [form, setForm] = useState<CaseForm>({ kind: "service" });
  const [values, setValues] = useState<CaseValues>({});
  const [preview, setPreview] = useState<CasePreview | null>(null);
  const [requestId, setRequestId] = useState("");
  const [error, setError] = useState<VatCaseErrorCode | null>(null);
  const [pending, start] = useTransition();
  const [moved, setMoved] = useState(false);

  const go = (next: Step) => { setError(null); setStep(next); setMoved(true); };
  const open = (next: CaseForm) => { setForm(next); setValues({}); go("form"); };
  const answer = (to: Answer["to"]) => {
    if (typeof to !== "string") return open(to);
    if (to === "ask") setAskBack(step);
    go(to);
  };
  const restart = (next: Tab) => { setTab(next); setValues({}); setPreview(null); go(FIRST[next]); };
  const back = (to: Step) => <Button variant="ghost" onClick={() => go(to)}>{t("vatCases.back")}</Button>;
  const firstOfForm: Step = form.kind === "service" ? "what" : form.kind === "goods" ? "duty" : "why";

  function show(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = caseValues(new FormData(event.currentTarget));
    setValues(typed);
    start(async () => {
      const result = await previewVatCase(typed).catch(() => ({ ok: false as const, code: "failed" as const }));
      if (!result.ok) return setError(result.code);
      setPreview(result.data);
      setRequestId(crypto.randomUUID());
      go("preview");
    });
  }

  function book() {
    start(async () => {
      const result = await postVatCase({ ...values, requestId }).catch(() => ({ ok: false as const, code: "failed" as const }));
      if (result.ok) go("done");
      else setError(result.code);
      router.refresh();
    });
  }

  let body: ReactNode = null;
  const question = QUESTIONS[step];
  if (question) body = (
    <Panel focus={moved} title={t(question.title)} hint={question.hint && t(question.hint)}><Choices>
      {question.answers.map((a) => <Button key={a.key} variant={a.tone} onClick={() => answer(a.to)}>{t(a.key)}</Button>)}
      {question.back && back(question.back)}
    </Choices></Panel>);
  if (step === "ask") body = <Panel focus={moved} title={t("vatCases.ask")} hint={t("vatCases.askHint")}><Choices>{back(askBack)}</Choices></Panel>;
  if (step === "form") body = (
    <Panel focus={moved} title={t(`vatCases.formTitle.${form.kind}`)}>
      <form onSubmit={show} className="flex max-w-xl flex-col gap-4" noValidate>
        <CaseFields form={form} accounts={accounts} companyId={companyId} firstDay={firstDay} values={values} />
        {error && <p role="alert" className="text-sm text-bad">{t(vatCaseErrorKey(error))}</p>}
        <Choices>
          <Button type="submit" variant="primary" disabled={pending}>{pending ? t("vatCases.preparing") : t("vatCases.show")}</Button>
          {back(firstOfForm)}
        </Choices>
      </form>
    </Panel>);
  if (step === "preview" && preview) body = (
    <Panel focus={moved} title={t("vatCases.preview.title")}>
      <CaseEntry preview={preview} />
      {error && <p role="alert" className="text-sm text-bad">{t(vatCaseErrorKey(error))}</p>}
      <Choices>
        <Button variant="primary" disabled={pending} onClick={book}>{pending ? t("vatCases.posting") : t("vatCases.post")}</Button>
        <Button variant="ghost" disabled={pending} onClick={() => go("form")}>{t("vatCases.edit")}</Button>
      </Choices>
    </Panel>);
  if (step === "done") body = (
    <Panel focus={moved} title={t("vatCases.done")}><Choices>
      <Button onClick={() => restart(tab)}>{t("vatCases.another")}</Button>
    </Choices></Panel>);

  return (
    <section aria-label={t("nav.vatSpecialCases")} className="mt-2">
      <div className="mb-5 flex flex-wrap gap-2">
        {(["abroad", "sale"] as const).map((name) => (
          <Button key={name} aria-pressed={tab === name} className="aria-pressed:border-ink-3 aria-pressed:bg-sel"
            onClick={() => restart(name)}>{t(`vatCases.tab.${name}`)}</Button>
        ))}
      </div>
      <div key={step} className="rounded-(--r-lg) border border-rule-2 p-4">{body}</div>
    </section>
  );
}
