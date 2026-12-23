"use client";

import { useId, useState, type InputHTMLAttributes } from "react";
import { Button } from "./Button";
import { CONTROL, FieldWrapper } from "./Field";
import {
  checkPostingDate,
  formatDate,
  isPostingAllowed,
  type PostingDateCheck,
  type SealedMonth,
} from "./postingDate";

type Of<K extends PostingDateCheck["kind"]> = Extract<PostingDateCheck, { kind: K }>;

/**
 * The texts for each case, as props. Own-business mode passes plain words
 * ("Tetori është mbyllur..."), accountant mode the accounting terms.
 */
export type DateFieldMessages = {
  previous: (c: Of<"previous">) => string;
  future: (c: Of<"future">) => string;
  sealed: (c: Of<"sealed">) => string;
  wrongYear: (c: Of<"wrongYear">) => string;
  outOfRange: (c: Of<"outOfRange">) => string;
  invalid: string;
  /** The button that fills in a suggested date, e.g. (date) => `Përdor ${date}` */
  useDate: (date: string) => string;
};

type DateFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue" | "onChange" | "type"> & {
  label: string;
  hint?: string;
  /** Keeps the notice's space, so a button below doesn't move away from the click that blurs the field. "short": one or two lines. */
  reserveNotice?: boolean | "short";
  messages: DateFieldMessages;
  /** ISO dates. `today` comes from the server, like the months. */
  today: string;
  defaultValue?: string;
  openMonths: string[];
  sealedMonths: SealedMonth[];
  /** Called after each check. Use isPostingAllowed(check) to enable posting. */
  onCheck?: (check: PostingDateCheck | null) => void;
};

function messageFor(check: PostingDateCheck, m: DateFieldMessages): string | null {
  switch (check.kind) {
    case "ok":
      return null;
    case "previous":
      return m.previous(check);
    case "future":
      return m.future(check);
    case "sealed":
      return m.sealed(check);
    case "wrongYear":
      return m.wrongYear(check);
    case "outOfRange":
      return m.outOfRange(check);
    case "invalid":
      return m.invalid;
  }
}

export function DateField({
  label,
  hint,
  reserveNotice,
  messages,
  today,
  defaultValue,
  openMonths,
  sealedMonths,
  onCheck,
  id,
  className = "",
  onBlur,
  onKeyDown,
  ...rest
}: DateFieldProps) {
  const auto = useId();
  const fid = id ?? auto;
  const [text, setText] = useState(defaultValue ? formatDate(defaultValue) : "");
  const [check, setCheck] = useState<PostingDateCheck | null>(null);

  function run(value: string) {
    const next = value.trim() === "" ? null : checkPostingDate(value, { today, openMonths, sealedMonths });
    setCheck(next);
    onCheck?.(next);
  }

  function applySuggestion(iso: string) {
    const shown = formatDate(iso);
    setText(shown);
    run(shown);
  }

  const notice = check && messageFor(check, messages);
  const blocked = check !== null && !isPostingAllowed(check);
  const suggested =
    check?.kind === "wrongYear" ? check.suggestion : check?.kind === "sealed" ? check.firstOpenDay : null;

  return (
    <FieldWrapper id={fid} label={label} message={notice ? undefined : hint}>
      <input
        id={fid}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={text}
        aria-invalid={blocked ? true : undefined}
        aria-describedby={notice ? `${fid}-notice` : hint ? `${fid}-msg` : undefined}
        onChange={(e) => {
          setText(e.target.value);
          if (check) {
            setCheck(null);
            onCheck?.(null);
          }
        }}
        onBlur={(e) => {
          run(text);
          onBlur?.(e);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") run(text);
          onKeyDown?.(e);
        }}
        className={`${CONTROL} tabular-nums ${blocked ? "border-bad" : "border-input"} ${className}`}
        {...rest}
      />
      <div className={reserveNotice === "short" ? "min-h-14" : reserveNotice ? "min-h-32 sm:min-h-28" : notice ? undefined : "hidden"}>
        {notice && (
          <div
            id={`${fid}-notice`}
            role={blocked ? "alert" : "status"}
            className={`flex flex-wrap items-center gap-2 rounded-(--r) px-3 py-2 text-sm ${
              blocked ? "bg-bad-bg text-bad" : "bg-warn-bg text-warn"
            }`}
          >
            <span className="mr-auto">{notice}</span>
            {suggested && <Button onClick={() => applySuggestion(suggested)}>{messages.useDate(formatDate(suggested))}</Button>}
          </div>
        )}
      </div>
    </FieldWrapper>
  );
}
