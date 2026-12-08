"use client";

// "Pagat" (#215): the employee dialog (add or change, with the month's amounts while the gross is typed) and
// "Regjistro pagat" with its confirm dialog. The actions write as the signed-in user. The browser computes only
// to show the amounts: the database computes again when the month is posted.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { formatMoney, toCents } from "../../lib/money";
import { addEmployee, postPayroll, updateEmployee } from "../../modules/payroll/actions";
import { belowMinimum, payrollAmounts, ratesOn, type PayrollRateRow } from "../../modules/payroll/calc";
import { payrollErrorKey, type PayrollErrorCode } from "../../modules/payroll/errors";
import type { Employee } from "../../modules/payroll/queries";
import { useT } from "../shell/i18n";
import { Button } from "../ui/Button";
import { TextField } from "../ui/Field";
import { MoneyField } from "../ui/MoneyField";

type Outcome = { ok: true } | { ok: false; code: PayrollErrorCode };

/** A button and its dialog. The form is new on every opening, so its fields start again. */
function FormDialog({ trigger, ariaLabel, primary, title, confirm, run, children }: {
  trigger: string; ariaLabel?: string; primary?: boolean; title: string; confirm: string;
  run: (data: FormData) => Promise<Outcome>; children: ReactNode;
}) {
  const t = useT();
  const router = useRouter();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(0);
  const [error, setError] = useState<PayrollErrorCode | null>(null);
  const [pending, start] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    start(async () => {
      const result = await run(data).catch((): Outcome => ({ ok: false, code: "failed" }));
      if (result.ok) dialog.current?.close();
      else setError(result.code);
      router.refresh();
    });
  }

  return (
    <>
      <Button variant={primary ? "primary" : "soft"} aria-label={ariaLabel}
        onClick={() => { setError(null); setOpened((n) => n + 1); dialog.current?.showModal(); }}>{trigger}</Button>
      <dialog ref={dialog} aria-labelledby={titleId}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-(--r-lg) border border-rule bg-bg p-5 text-left text-ink backdrop:bg-black/40">
        <form key={opened} onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <h2 id={titleId} className="text-base font-semibold">{title}</h2>
          {children}
          {error && <p role="alert" className="text-sm text-bad">{t(payrollErrorKey(error))}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={pending} onClick={() => dialog.current?.close()}>{t("payroll.form.cancel")}</Button>
            <Button type="submit" variant="primary" disabled={pending}>{pending ? t("payroll.form.saving") : confirm}</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}

type Month = { label: string; firstDay: string; lastDay: string; rates: PayrollRateRow[] };

/** The fields of one employee, and what the typed gross gives in the month on screen. */
function EmployeeFields({ employee, month }: { employee?: Employee; month: Month }) {
  const t = useT();
  const [gross, setGross] = useState<string | null>(employee?.gross ?? null);
  const rates = ratesOn(month.rates, month.lastDay);
  const amounts = gross !== null && rates && toCents(gross) > BigInt(0) ? payrollAmounts(gross, rates) : null;
  return (
    <>
      <TextField name="name" required maxLength={200} autoComplete="off" defaultValue={employee?.name} label={t("payroll.form.name")} />
      <MoneyField label={t("payroll.form.gross")} value={gross} onChange={setGross} labels={{
        invalid: t("opening.money.invalid"),
        question: (value) => t("opening.money.question", { amount: value }),
        yes: t("opening.money.yes"),
        no: t("opening.money.no"),
      }} />
      <input type="hidden" name="gross" value={gross ?? ""} />
      {amounts && rates && (
        <p className="text-sm text-ink-2" aria-live="polite">
          {t("payroll.form.preview", { month: month.label, pension: formatMoney(amounts.employeePension),
            tax: formatMoney(amounts.wageTax), net: formatMoney(amounts.net), employer: formatMoney(amounts.employerPension) })}
          {rates.minimumWage !== null && belowMinimum(gross!, rates)
            && <span className="block">{t("payroll.belowMinimum", { amount: formatMoney(rates.minimumWage) })}</span>}
        </p>
      )}
      <TextField name="startDate" type="date" required defaultValue={employee?.startDate ?? month.firstDay} label={t("payroll.form.start")} />
      <TextField name="endDate" type="date" defaultValue={employee?.endDate ?? ""} min={employee?.startDate}
        label={t("payroll.form.end")} hint={t("payroll.form.endHint")} />
    </>
  );
}

const fields = (data: FormData) => ({
  name: data.get("name"), gross: data.get("gross"), startDate: data.get("startDate"), endDate: data.get("endDate"),
});
/** What the dialogs send to addEmployee and updateEmployee, all from the form. The actions check all of it again. */
export const newEmployeeInput = (data: FormData) => ({ companyId: data.get("companyId"), ...fields(data) });
export const employeeChangeInput = (data: FormData) => ({ id: data.get("id"), ...fields(data) });

export function AddEmployee({ companyId, month }: { companyId: string; month: Month }) {
  const t = useT();
  return (
    <FormDialog trigger={t("payroll.add")} title={t("payroll.form.addTitle")} confirm={t("payroll.form.save")}
      run={(data) => addEmployee(newEmployeeInput(data))}>
      <input type="hidden" name="companyId" value={companyId} />
      <EmployeeFields month={month} />
    </FormDialog>
  );
}

export function EditEmployee({ employee, month }: { employee: Employee; month: Month }) {
  const t = useT();
  return (
    <FormDialog trigger={t("payroll.edit")} ariaLabel={t("payroll.editLabel", { name: employee.name })}
      title={t("payroll.editLabel", { name: employee.name })} confirm={t("payroll.form.save")}
      run={(data) => updateEmployee(employeeChangeInput(data))}>
      <input type="hidden" name="id" value={employee.id} />
      <EmployeeFields employee={employee} month={month} />
    </FormDialog>
  );
}

/** "Regjistro pagat e tetorit": one entry for the month, through post_payroll. A disabled button says why. */
export function PostPayroll({ periodId, month, count, gross, blocked }: {
  periodId: string; month: string; count: number; gross: string; blocked: PayrollErrorCode | null;
}) {
  const t = useT();
  const label = t("payroll.post.button", { month });
  if (blocked) return <Button variant="primary" disabledReason={t(payrollErrorKey(blocked))}>{label}</Button>;
  return (
    <FormDialog primary trigger={label} title={label} confirm={t("payroll.post.confirm")} run={() => postPayroll(periodId)}>
      <p className="text-sm text-ink-2">{t("payroll.post.explain", { count, gross })}</p>
    </FormDialog>
  );
}
