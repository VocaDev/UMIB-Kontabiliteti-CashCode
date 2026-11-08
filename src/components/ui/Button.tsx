import { useId, type ButtonHTMLAttributes } from "react";

type Variant = "primary" | "soft" | "danger" | "ghost";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-primary text-primary-ink hover:opacity-90",
  soft: "bg-soft text-ink hover:bg-soft-2",
  danger: "bg-bad-bg text-bad hover:opacity-90",
  ghost: "text-ink-2 hover:bg-hover",
};

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  /** A disabled button always says why. The text is shown next to the button. */
  disabledReason?: string;
};

export function Button({
  variant = "soft",
  disabledReason,
  disabled,
  className = "",
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  const reasonId = useId();
  const button = (
    <button
      type={type}
      disabled={disabled || !!disabledReason}
      aria-describedby={disabledReason ? reasonId : undefined}
      className={`inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-(--r) px-3.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:border disabled:border-dashed disabled:border-input disabled:bg-head disabled:text-ink-3 disabled:hover:opacity-100 ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
  if (!disabledReason) return button;
  return (
    <span className="inline-flex items-center gap-3">
      {button}
      <span id={reasonId} className="text-xs text-ink-3">
        {disabledReason}
      </span>
    </span>
  );
}
