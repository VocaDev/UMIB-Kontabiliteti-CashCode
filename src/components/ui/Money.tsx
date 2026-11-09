import { MONEY_FORMAT, moneyParts, type MoneyInput } from "../../lib/money";

type MoneyProps = {
  value: MoneyInput | null | undefined;
  /** Accountant's double underline, for final totals. */
  double?: boolean;
  className?: string;
};

export function Money({ value, double = false, className = "" }: MoneyProps) {
  if (value === null || value === undefined) {
    return <span className={`text-ink-3 ${className}`}>{MONEY_FORMAT.empty}</span>;
  }
  const { negative, whole, fraction } = moneyParts(value);
  return (
    <span
      className={`whitespace-nowrap tabular-nums ${
        double ? "underline decoration-double underline-offset-4" : ""
      } ${className}`}
    >
      {negative ? MONEY_FORMAT.minus : ""}
      {whole}
      <span className="text-[0.8em]">
        {MONEY_FORMAT.decimal}
        {fraction}
      </span>
    </span>
  );
}
