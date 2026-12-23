"use client";

// "Pajisjet" (#216): the asset dialog (register or change, with the plan while the cost is typed) and
// "Regjistro amortizimin" with its confirm dialog. The actions write as the signed-in user. The browser computes
// only to show the plan: the database computes again when the month is posted.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { formatMoney, fromCents, toCents } from "../../lib/money";
import { addAsset, disposeAsset, postDepreciation, updateAsset } from "../../modules/assets/actions";
import { depreciationPlan } from "../../modules/assets/calc";
import { assetErrorKey, type AssetErrorCode } from "../../modules/assets/errors";
import type { AssetAccount, AssetMonth } from "../../modules/assets/queries";
import { useI18n, useT } from "../shell/i18n";
import type { MessageKey } from "../shell/messages";
import { Button } from "../ui/Button";
import { SelectField, TextField } from "../ui/Field";
import { MoneyField } from "../ui/MoneyField";

type Outcome = { ok: true } | { ok: false; code: AssetErrorCode };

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
  const [error, setError] = useState<AssetErrorCode | null>(null);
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
        className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-(--r-lg) border border-rule bg-bg p-5 text-left text-ink backdrop:bg-black/40">
        <form key={opened} onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <h2 id={titleId} className="text-base font-semibold">{title}</h2>
          {children}
          {error && <p role="alert" className="text-sm text-bad">{t(assetErrorKey(error))}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={pending} onClick={() => dialog.current?.close()}>{t("assets.form.cancel")}</Button>
            <Button type="submit" variant="primary" disabled={pending}>{pending ? t("assets.form.saving") : confirm}</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}

/** "2026-11" → "nëntor 2026", in the browser. */
function useYearMonth() {
  const t = useT();
  return (value: string) => `${t(`month.${Number(value.slice(5, 7))}` as MessageKey)} ${value.slice(0, 4)}`;
}

/** 1290, 1291 …: what was depreciated so far, never the asset itself. */
const isAccumulated = (code: string) => code.startsWith("129");

/** The fields of one asset, and the plan the typed cost, years and date give. */
function AssetFields({ asset, accounts, firstDay }: { asset?: AssetMonth; accounts: AssetAccount[]; firstDay: string }) {
  const { t, lang } = useI18n();
  const yearMonth = useYearMonth();
  const [cost, setCost] = useState<string | null>(asset?.cost ?? null);
  const [years, setYears] = useState(String(asset?.years ?? 5));
  const [date, setDate] = useState(asset?.purchaseDate ?? firstDay);
  let plan = null;
  try {
    plan = cost !== null && toCents(cost) > BigInt(0) ? depreciationPlan(cost, Number(years), date) : null;
  } catch {
    plan = null; // years or a date the database refuses too: no plan shown
  }
  const options = (type: AssetAccount["type"], fits = (code: string) => Boolean(code)) => accounts.filter((a) => a.type === type && fits(a.code))
    .map((a) => ({ value: a.id, label: `${a.code} ${lang === "sq" ? a.nameSq : a.nameEn}` }));
  const byCode = (code: string) => accounts.find((a) => a.code === code)?.id ?? "";
  const [assetAccount, setAssetAccount] = useState(asset?.assetAccountId ?? byCode("1200"));
  const [accumulated, setAccumulated] = useState(asset?.accumulatedAccountId ?? byCode("1290"));
  // Vehicles (1210) have their own accumulated depreciation, 1291 (#233). An account the person chose stays.
  function chooseAsset(id: string) {
    setAssetAccount(id);
    const [from, to] = id === byCode("1210") ? ["1290", "1291"] : ["1291", "1290"];
    if (accumulated === byCode(from) && byCode(to)) setAccumulated(byCode(to));
  }
  return (
    <>
      <TextField name="name" required maxLength={200} autoComplete="off" defaultValue={asset?.name} label={t("assets.form.name")} />
      <TextField name="purchaseDate" type="date" required value={date} onChange={(e) => setDate(e.target.value)} label={t("assets.form.date")} />
      <MoneyField label={t("assets.form.cost")} value={cost} onChange={setCost} labels={{
        invalid: t("opening.money.invalid"),
        question: (value) => t("opening.money.question", { amount: value }),
        yes: t("opening.money.yes"),
        no: t("opening.money.no"),
      }} />
      <input type="hidden" name="cost" value={cost ?? ""} />
      <TextField name="years" type="number" inputMode="numeric" min={1} max={50} step={1} required value={years}
        onChange={(e) => setYears(e.target.value)} label={t("assets.form.years")} hint={t("assets.form.yearsHint")} />
      {plan && (
        <p className="text-sm text-ink-2" aria-live="polite">
          {t("assets.form.preview", { monthly: formatMoney(plan.monthly), months: plan.months,
            first: yearMonth(plan.firstMonth), last: yearMonth(plan.lastMonth) })}
          {plan.last !== plan.monthly && <span className="block">{t("assets.form.last", { last: formatMoney(plan.last) })}</span>}
        </p>
      )}
      <SelectField name="assetAccountId" label={t("assets.form.asset")} options={options("asset", (code) => !isAccumulated(code))}
        value={assetAccount} onChange={(e) => chooseAsset(e.target.value)} />
      {/* Kontix has the right two already. The accountant opens this to choose others. */}
      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-link">{t("assets.form.accounts")}</summary>
        <div className="mt-3 flex flex-col gap-4">
          <SelectField name="accumulatedAccountId" label={t("assets.form.accumulated")} options={options("asset", isAccumulated)}
            value={accumulated} onChange={(e) => setAccumulated(e.target.value)} />
          <SelectField name="expenseAccountId" label={t("assets.form.expense")} options={options("expense")}
            defaultValue={asset?.expenseAccountId ?? byCode("6300")} />
        </div>
      </details>
    </>
  );
}

const fields = (data: FormData) => ({
  name: data.get("name"), purchaseDate: data.get("purchaseDate"), cost: data.get("cost"), years: data.get("years"),
  assetAccountId: data.get("assetAccountId"), accumulatedAccountId: data.get("accumulatedAccountId"),
  expenseAccountId: data.get("expenseAccountId"),
});
/** What the dialogs send to addAsset and updateAsset, all from the form. The actions check all of it again. */
export const newAssetInput = (data: FormData) => ({ companyId: data.get("companyId"), ...fields(data) });
export const assetChangeInput = (data: FormData) => ({ id: data.get("id"), ...fields(data) });

export function AddAsset({ companyId, accounts, firstDay }: { companyId: string; accounts: AssetAccount[]; firstDay: string }) {
  const t = useT();
  return (
    <FormDialog trigger={t("assets.add")} title={t("assets.form.addTitle")} confirm={t("assets.form.save")}
      run={(data) => addAsset(newAssetInput(data))}>
      <input type="hidden" name="companyId" value={companyId} />
      <AssetFields accounts={accounts} firstDay={firstDay} />
    </FormDialog>
  );
}

export function EditAsset({ asset, accounts }: { asset: AssetMonth; accounts: AssetAccount[] }) {
  const t = useT();
  return (
    <FormDialog trigger={t("assets.edit")} ariaLabel={t("assets.editLabel", { name: asset.name })}
      title={t("assets.editLabel", { name: asset.name })} confirm={t("assets.form.save")}
      run={(data) => updateAsset(assetChangeInput(data))}>
      <input type="hidden" name="id" value={asset.assetId} />
      <AssetFields asset={asset} accounts={accounts} firstDay={asset.purchaseDate} />
    </FormDialog>
  );
}

/** What the sale dialog sends to disposeAsset. */
export const disposalInput = (data: FormData) => ({
  assetId: data.get("assetId"), date: data.get("date"), proceeds: data.get("proceeds"), accountId: data.get("accountId"),
});

function DisposalFields({ asset, accounts, month, vatRegistered }: {
  asset: AssetMonth; accounts: AssetAccount[]; month: string; vatRegistered: boolean;
}) {
  const { t, lang } = useI18n();
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const lastDay = `${month}-${days}`;
  const [date, setDate] = useState(lastDay);
  const [proceeds, setProceeds] = useState<string | null>(null);
  // The book value is of the month on screen; for a date in another month only the database knows.
  const left = date.startsWith(month) ? toCents(asset.bookValue) : null;
  const result = left === null || proceeds === null ? null : toCents(proceeds) - left;
  const money = accounts.filter((a) => a.type === "money");
  return (
    <>
      <p className="text-sm text-ink-2">{t("assets.sell.explain")}</p>
      {/* dispose_asset posts no VAT: a VAT-registered company sells through an invoice, and scraps the asset here. */}
      {vatRegistered && <p className="text-sm text-ink">{t("assets.sell.vat")}</p>}
      <TextField name="date" type="date" required min={asset.purchaseDate > `${month}-01` ? asset.purchaseDate : `${month}-01`}
        max={lastDay} value={date} onChange={(e) => setDate(e.target.value)} label={t("assets.sell.date")} />
      <MoneyField label={t("assets.sell.proceeds")} hint={t("assets.sell.proceedsHint")} value={proceeds} onChange={setProceeds} labels={{
        invalid: t("opening.money.invalid"),
        question: (value) => t("opening.money.question", { amount: value }),
        yes: t("opening.money.yes"),
        no: t("opening.money.no"),
      }} />
      <input type="hidden" name="proceeds" value={proceeds ?? ""} />
      <SelectField name="accountId" label={t("assets.sell.account")} hint={t("assets.sell.accountHint")}
        options={money.map((a) => ({ value: a.id, label: `${a.code} ${lang === "sq" ? a.nameSq : a.nameEn}` }))}
        defaultValue={money.find((a) => a.code === "2430")?.id} />
      {left !== null && (
        <p className="text-sm text-ink-2" aria-live="polite">
          {t("assets.sell.left", { left: formatMoney(left) })}
          {result !== null && <span className="block font-medium text-ink">{t(`assets.sell.${outcome(result)}`, { amount: absolute(result) })}</span>}
        </p>
      )}
    </>
  );
}

const ZERO = BigInt(0);
const outcome = (result: bigint) => (result > ZERO ? "gain" : result < ZERO ? "loss" : "even");
const absolute = (result: bigint) => formatMoney(fromCents(result < ZERO ? -result : result));

/** "Shit ose nxirr nga përdorimi" (#233): one entry through dispose_asset. month is YYYY-MM, the month on screen. */
export function DisposeAsset(props: { asset: AssetMonth; accounts: AssetAccount[]; month: string; vatRegistered: boolean }) {
  const t = useT();
  const name = props.asset.name;
  return (
    <FormDialog trigger={t("assets.sell")} ariaLabel={t("assets.sellLabel", { name })} title={t("assets.sell.title", { name })}
      confirm={t("assets.sell.confirm")} run={(data) => disposeAsset(disposalInput(data))}>
      <input type="hidden" name="assetId" value={props.asset.assetId} />
      <DisposalFields {...props} />
    </FormDialog>
  );
}

/** "Regjistro amortizimin e dhjetorit": one entry for the month, through post_depreciation. A disabled button says why. */
export function PostDepreciation({ periodId, month, count, total, blocked }: {
  periodId: string; month: string; count: number; total: string; blocked: AssetErrorCode | null;
}) {
  const t = useT();
  const label = t("assets.post.button", { month });
  if (blocked) return <Button variant="primary" disabledReason={t(assetErrorKey(blocked))}>{label}</Button>;
  return (
    <FormDialog primary trigger={label} title={label} confirm={t("assets.post.confirm")} run={() => postDepreciation(periodId)}>
      <p className="text-sm text-ink-2">{t("assets.post.explain", { count, total })}</p>
    </FormDialog>
  );
}
