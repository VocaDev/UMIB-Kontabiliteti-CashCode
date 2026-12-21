"use client";

// "Shko te <muaji>" on Muaji (B17): months are sealed in order, so when an earlier month is still open
// the checklist offers to open that month. It chooses the month the way the period picker does.
import { useRouter } from "next/navigation";
import { BUSINESS_PERIOD_COOKIE, writeCookie } from "../shell/preferences";

export function GoToMonth({ periodKey, label }: { periodKey: string; label: string }) {
  const router = useRouter();
  return (
    <button type="button" className="font-medium text-link underline max-sm:-my-2.5 max-sm:py-2.5"
      onClick={() => {
        writeCookie(BUSINESS_PERIOD_COOKIE, periodKey);
        router.refresh();
      }}>
      {label}
    </button>
  );
}
