"use client";

// What a person can do with an open bank line when no suggestion fits (#237): pick an open invoice, or write the
// line to an account as an expense or as income. The choices come once for the whole list, through a context, and
// a line draws them only when it is opened, so a long statement stays light.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { createContext, useContext, useId, useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { MatchError, MatchResult } from "../../modules/bank/matching-actions";
import { accountGroups, fittingTargets, owedExactly, type LineToMatch, type MatchTargets } from "../../modules/bank/target-choice";
import { formatMoney } from "../../lib/money";
import { useT } from "../shell/i18n";
import { Button } from "../ui/Button";
import { CONTROL, FieldWrapper, SelectField } from "../ui/Field";
import { matchErrorKey, type ConfirmMatch } from "./bank-matching-client";

export type PostToAccount = (input: { companyId: string; lineId: string; accountId: string }) => Promise<MatchResult>;

const Targets = createContext<MatchTargets>({ open: [], accounts: [] });

export function MatchTargetsProvider({ targets, children }: { targets: MatchTargets; children: ReactNode }) {
  return <Targets value={targets}>{children}</Targets>;
}

type FormProps = {
  companyId: string; lineId: string; line: LineToMatch;
  /** The ledger account of the line's own bank: it can't be the other side. */
  bankAccount: string;
  confirm: ConfirmMatch; post: PostToAccount;
};

export function LineActions(props: FormProps) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState<"pick" | "write" | null>(null);
  const toggle = (which: "pick" | "write") => setOpen(open === which ? null : which);
  const moneyIn = !props.line.amount.startsWith("-");
  return (
    <div className={open ? "basis-full" : undefined}>
      <div className="flex flex-wrap gap-2">
        <Button aria-expanded={open === "pick"} aria-controls={id} onClick={() => toggle("pick")}>{t("bank.match.pick")}</Button>
        <Button aria-expanded={open === "write"} aria-controls={id} onClick={() => toggle("write")}>
          {t(moneyIn ? "bank.match.write.in" : "bank.match.write.out")}
        </Button>
      </div>
      <div id={id}>
        {open === "pick" && <PickForm {...props} />}
        {open === "write" && <WriteForm {...props} />}
      </div>
    </div>
  );
}

/** Sends the choice; an empty one asks for it instead. A line that someone matched meanwhile is drawn again. */
function useChoice(empty: MatchError, send: (choice: string) => Promise<MatchResult>) {
  const router = useRouter();
  const [error, setError] = useState<MatchError | null>(null);
  const [pending, start] = useTransition();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const choice = String(new FormData(event.currentTarget).get("choice") ?? "");
    if (!choice) return setError(empty);
    start(async () => {
      const result = await send(choice);
      setError(result.ok ? null : result.code);
      if (result.ok || result.code === "alreadyMatched") router.refresh();
    });
  };
  return { error, pending, submit, clear: () => setError(null) };
}

const FORM = "mt-3 flex max-w-xl flex-col items-start gap-3 rounded-(--r) bg-soft p-3";

export function PickForm({ companyId, lineId, line, confirm }: FormProps) {
  const t = useT();
  const targets = fittingTargets(useContext(Targets).open, line);
  const { error, pending, submit, clear } = useChoice("noChoice", (choice) => {
    const target = targets.find((one) => one.id === choice);
    if (!target) return Promise.resolve({ ok: false, code: "changed" });
    return confirm({ companyId, lineId, invoiceId: target.kind === "bill" ? null : target.id, entryId: target.kind === "bill" ? target.id : null });
  });
  if (!targets.length) return <p className={`${FORM} text-sm text-ink-2`}>{t("bank.match.pick.none")}</p>;
  return (
    <form onSubmit={submit} noValidate className={FORM}>
      <div className="w-full min-w-0">
        <SelectField name="choice" required defaultValue="" onChange={clear} label={t("bank.match.pick.label")} placeholder={t("bank.match.pick.choose")}
          error={error ? t(matchErrorKey(error)) : undefined}
          options={targets.map((target) => ({ value: target.id, label: `${target.label} · ${formatMoney(target.amountOpen)} €` }))} />
      </div>
      <Button type="submit" variant="primary" disabled={pending}>{pending ? t("bank.match.linking") : t("bank.match.pick.save")}</Button>
    </form>
  );
}

export function WriteForm({ companyId, lineId, line, bankAccount, post }: FormProps) {
  const t = useT();
  const id = useId();
  const accounts = useContext(Targets).accounts.filter((account) => account.id !== bankAccount);
  const groups = accountGroups(accounts, line);
  const { error, pending, submit, clear } = useChoice("account", (accountId) => post({ companyId, lineId, accountId }));
  return (
    <form onSubmit={submit} noValidate className={FORM}>
      <div className="w-full min-w-0">
        <FieldWrapper id={id} label={t("bank.match.write.label")} error={error !== null}
          message={t(error ? matchErrorKey(error) : "bank.match.write.help")}>
          <select id={id} name="choice" required defaultValue={owedExactly(accounts, line)?.id ?? ""} onChange={clear} aria-invalid={error ? true : undefined}
            aria-describedby={`${id}-msg`} className={`${CONTROL} ${error ? "border-bad" : "border-input"}`}>
            <option value="">{t("bank.match.write.choose")}</option>
            {groups.map(({ group, accounts }) => (
              <optgroup key={group} label={t(`bank.match.write.${group}`)}>
                {accounts.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}{group === "owed" || group === "due" ? ` · ${formatMoney(account[group]!)} €` : ""}</option>)}
              </optgroup>
            ))}
          </select>
        </FieldWrapper>
      </div>
      <Button type="submit" variant="primary" disabled={pending}>{pending ? t("bank.match.write.saving") : t("bank.match.write.save")}</Button>
    </form>
  );
}
