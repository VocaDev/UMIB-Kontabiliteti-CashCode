import { formatMoney } from "../../lib/money";

export function MoneyFields({ fields }: { fields: { label: string; value: bigint | null }[] }) {
  return <dl className="mt-3 grid min-w-0 grid-cols-2 gap-x-4 gap-y-2 sm:flex sm:flex-wrap sm:gap-x-6">
    {fields.map(({ label, value }) => <div key={label} className="min-w-0">
      <dt className="text-xs text-ink-2 wrap-anywhere">{label}</dt>
      <dd className="text-sm font-medium tabular-nums wrap-anywhere">
        {formatMoney(value)}{value !== null && " €"}
      </dd>
    </div>)}
  </dl>;
}
