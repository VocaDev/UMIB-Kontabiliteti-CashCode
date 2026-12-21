"use client";

// A month that opens a page on that month (#219): it chooses the month the way the period picker does, then goes
// there and refreshes, so the picker in the frame shows the same month. A real link, so it also opens in a new tab.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BUSINESS_PERIOD_COOKIE, writeCookie } from "../shell/preferences";

export function MonthLink({ periodKey, href, label }: { periodKey: string; href: string; label: string }) {
  const router = useRouter();
  return (
    <Link href={href} prefetch={false} className="font-medium text-link underline" onClick={(event) => {
      writeCookie(BUSINESS_PERIOD_COOKIE, periodKey);
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      router.push(href);
      router.refresh();
    }}>
      {label}
    </Link>
  );
}
