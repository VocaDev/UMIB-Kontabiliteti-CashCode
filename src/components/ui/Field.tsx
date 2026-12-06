import { useId, type InputHTMLAttributes, type SelectHTMLAttributes } from "react";

type FieldText = { label: string; hint?: string; error?: string };

export const CONTROL =
  "h-10 w-full rounded-(--r) sm:h-9 border bg-field px-3 text-ink placeholder:text-ink-3 disabled:bg-head disabled:text-ink-3";

export function FieldWrapper({
  id,
  label,
  message,
  error,
  children,
}: {
  id: string;
  label: string;
  message?: string;
  error?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-ink-2">
        {label}
      </label>
      {children}
      {message && (
        <p id={`${id}-msg`} className={`text-xs ${error ? "text-bad" : "text-ink-3"}`}>
          {message}
        </p>
      )}
    </div>
  );
}

export function TextField({
  label,
  hint,
  error,
  id,
  className = "",
  ...rest
}: FieldText & InputHTMLAttributes<HTMLInputElement>) {
  const auto = useId();
  const fid = id ?? auto;
  const message = error ?? hint;
  return (
    <FieldWrapper id={fid} label={label} message={message} error={!!error}>
      <input
        id={fid}
        aria-invalid={error ? true : undefined}
        aria-describedby={message ? `${fid}-msg` : undefined}
        className={`${CONTROL} ${error ? "border-bad" : "border-input"} ${className}`}
        {...rest}
      />
    </FieldWrapper>
  );
}

export function SelectField({
  label,
  hint,
  error,
  id,
  options,
  placeholder,
  className = "",
  ...rest
}: FieldText &
  SelectHTMLAttributes<HTMLSelectElement> & {
    options: { value: string; label: string }[];
    placeholder?: string;
  }) {
  const auto = useId();
  const fid = id ?? auto;
  const message = error ?? hint;
  return (
    <FieldWrapper id={fid} label={label} message={message} error={!!error}>
      <select
        id={fid}
        aria-invalid={error ? true : undefined}
        aria-describedby={message ? `${fid}-msg` : undefined}
        className={`${CONTROL} ${error ? "border-bad" : "border-input"} ${className}`}
        {...rest}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FieldWrapper>
  );
}
