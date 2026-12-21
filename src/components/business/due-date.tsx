// A due date in a list. One that has passed is red and says so in words, so it stands out without the colour too.
// Relative imports, so vitest can load this file.
import { formatDate } from "../ui/postingDate";
import type { T } from "./i18n";

export function DueDate({ date, late, t }: { date: string; late: boolean; t: T }) {
  if (!late) return formatDate(date);
  return (
    <span className="font-medium text-bad">
      {formatDate(date)}
      <span className="lt:block lt:text-[13px] lt:font-normal"><span className="lt:hidden"> · </span>{t("cards.late")}</span>
    </span>
  );
}
