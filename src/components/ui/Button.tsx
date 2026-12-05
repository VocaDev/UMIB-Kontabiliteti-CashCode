import { useId, type ButtonHTMLAttributes } from "react";

type Variant = "primary" | "soft" | "danger" | "ghost";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-primary text-primary-ink hover:opacity-90",
  soft: "border border-rule-2 bg-bg text-ink hover:bg-hover",
  danger: "border border-rule-2 bg-bg text-bad hover:bg-bad-bg",
  ghost: "text-ink-2 hover:bg-hover",
};

/**
 * The look of a button, for a link that moves to another page. 40 px tall on a phone, 36 px
 * on a desktop. A disabled button is plain grey: no dashes, and the reason is written next to it.
 */
export function buttonClass(variant: Variant = "soft") {
  return `inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-(--r) px-3.5 text-sm font-medium transition-colors sm:h-9 disabled:cursor-not-allowed disabled:border-transparent disabled:bg-soft disabled:text-ink-3 disabled:hover:bg-soft ${VARIANTS[variant]}`;
}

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
      className={`${buttonClass(variant)} ${className}`}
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
