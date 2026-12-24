"use client";

import { useId, useRef, useState, type InputHTMLAttributes } from "react";
import { formatMoney, fromCents, parseMoneyInput } from "../../lib/money";
import { Button } from "./Button";
import { CONTROL, FieldWrapper } from "./Field";

/** All text comes in as props, so the field works with the translation files. */
export type MoneyFieldLabels = {
  invalid: string;
  /** Asked when the input is ambiguous, e.g. (amount) => `Keni menduar ${amount}?` */
  question: (amount: string) => string;
  yes: string;
  no: string;
};

type MoneyFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue" | "onChange" | "type"> & {
  label: string;
  hint?: string;
  labels: MoneyFieldLabels;
  /** The amount as a database decimal string ("1234.56"), or null when empty. */
  value: string | null;
  /** Called with a decimal string, also while typing, or null while the field is empty, invalid or waiting for an answer. */
  onChange: (value: string | null) => void;
  allowNegative?: boolean;
  /** See FieldWrapper: the label is off screen from a tablet up, under a heading line. */
  tableCell?: boolean;
};

/**
 * What the field shows after the parent sets a new value. A reset to null clears it
 * (e.g. a form after saving), unless the field is waiting on the "Keni menduar…?" answer.
 */
export function textForParentValue(value: string | null, current: string, waiting: boolean): string {
  if (value !== null) return formatMoney(value);
  return waiting ? current : "";
}

/** The amount of a text that has only one reading, else null: "1.234" waits for the question asked on leaving the field. */
export function amountWhileTyping(text: string, allowNegative = false): string | null {
  const parsed = parseMoneyInput(text, { allowNegative });
  return parsed.kind === "ok" ? fromCents(parsed.cents) : null;
}

export function MoneyField({
  label,
  hint,
  labels,
  tableCell,
  value,
  onChange,
  allowNegative = false,
  id,
  className = "",
  onBlur,
  onKeyDown,
  ...rest
}: MoneyFieldProps) {
  const auto = useId();
  const fid = id ?? auto;
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(value === null ? "" : formatMoney(value));
  const [synced, setSynced] = useState(value);
  const [error, setError] = useState(false);
  const [pending, setPending] = useState<bigint | null>(null);

  // A new value from the parent replaces what is shown, including a reset to empty.
  if (value !== synced) {
    setSynced(value);
    setText(textForParentValue(value, text, pending !== null));
    if (value === null && pending === null) setError(false);
  }

  function commit(cents: bigint) {
    const decimal = fromCents(cents);
    setText(formatMoney(cents));
    setSynced(decimal);
    setPending(null);
    setError(false);
    onChange(decimal);
  }

  function check() {
    if (text.trim() === "") {
      setError(false);
      setPending(null);
      setSynced(null);
      onChange(null);
      return;
    }
    const parsed = parseMoneyInput(text, { allowNegative });
    if (parsed.kind === "ok") return commit(parsed.cents);
    setSynced(null);
    onChange(null);
    if (parsed.kind === "ambiguous") {
      setPending(parsed.cents);
      setError(false);
    } else {
      setPending(null);
      setError(true);
    }
  }

  /**
   * The parent knows the amount while it is typed, not only when the field is left. Otherwise what the parent
   * draws from it (a preview, a total, an enabled button) moves the page under the click that left the field.
   */
  function typed(next: string) {
    setText(next);
    setError(false);
    setPending(null);
    const amount = amountWhileTyping(next, allowNegative);
    if (amount === synced) return;
    setSynced(amount);
    onChange(amount);
  }

  const message = error ? labels.invalid : hint;
  return (
    <FieldWrapper id={fid} label={label} message={message} tableCell={tableCell} error={error}>
      <div className="relative">
        <input
          ref={input}
          id={fid}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={text}
          aria-invalid={error ? true : undefined}
          aria-describedby={message ? `${fid}-msg` : undefined}
          onChange={(e) => typed(e.target.value)}
          onBlur={(e) => {
            check();
            onBlur?.(e);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") check();
            onKeyDown?.(e);
          }}
          className={`${CONTROL} pr-8 text-right tabular-nums ${error ? "border-bad" : "border-input"} ${className}`}
          {...rest}
        />
        <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-ink-3">
          €
        </span>
      </div>
      {pending !== null && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-(--r) bg-warn-bg px-3 py-2 text-sm text-warn">
          <span className="mr-auto">{labels.question(`${formatMoney(pending)} €`)}</span>
          <Button variant="primary" onClick={() => commit(pending)}>
            {labels.yes}
          </Button>
          <Button
            onClick={() => {
              setPending(null);
              input.current?.focus();
              input.current?.select();
            }}
          >
            {labels.no}
          </Button>
        </div>
      )}
    </FieldWrapper>
  );
}
