"use client";

// The last run of the chain check (#327): when it ran, what it found and how many entries it checked.
// The check runs each time the page loads. When "Verifiko tani" runs it again, the new time arrives in the
// same mounted component, and the title changes to "Kontrolluar tani" so the run is seen.
import { useState } from "react";
import { useT } from "../shell/i18n";
import { StatusTag } from "../ui/StatusTag";
import type { ChainResult } from "./chain-check";

export function LastCheck({ run, checked, result }: { run: { at: number; label: string }; checked: number; result: ChainResult }) {
  const t = useT();
  const [first] = useState(run.at);
  if (result.status === "error") return <p role="alert" className="mt-4 text-bad">{t("data.verifyError")}</p>;
  const broken = result.status === "broken";
  return (
    <div role="status" className="mt-3 rounded-(--r-lg) border border-rule-2 px-4 py-3 text-sm text-ink-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p><b className="font-semibold text-ink">{t(run.at === first ? "ceo.verify.checkedAt" : "books.verify.checkedNow")}</b> · {run.label}</p>
        {result.status !== "empty" && <StatusTag tone={broken ? "bad" : "ok"}>{t(broken ? "ceo.verify.broken" : "ceo.verify.valid")}</StatusTag>}
      </div>
      <p className="mt-1">{t("books.verify.checked", { count: checked })}</p>
      <p className="mt-1">
        {broken ? t("data.verifyBroken", { seq: result.seq }) : t(result.status === "valid" ? "data.verifyValid" : "data.verifyEmpty")}
      </p>
    </div>
  );
}
