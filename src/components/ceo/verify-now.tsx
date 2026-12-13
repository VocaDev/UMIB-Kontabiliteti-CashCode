"use client";

// "Verifiko tani": asks the server to run the check again and shows that it is running.
// The page reloads its data in place (the chosen entry stays open), then the "checked at"
// time on the page is the time of this run.
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useT } from "../shell/i18n";
import { Button } from "../ui/Button";

export function VerifyNowButton() {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <>
      <Button variant="primary" disabled={pending} onClick={() => start(() => router.refresh())}>
        {t(pending ? "ceo.verify.running" : "books.verify.now")}
      </Button>
      <span role="status" className="sr-only">{pending ? t("ceo.verify.running") : ""}</span>
    </>
  );
}
