"use client";

// A button that asks once before it acts: "Jo" on a draft and "Hiqe" on Muaji (#388, #389). The question opens in
// place, so it works the same on a phone. Relative imports, so vitest can load this file (it has no "@/" alias).
import { useState } from "react";
import { Button } from "../ui";

export function ConfirmButton({ label, question, confirm, cancel, busy, onConfirm, ariaLabel }: {
  label: string; question: string; confirm: string; cancel: string; busy: boolean; onConfirm: () => void;
  /** Says which row the button is for, when the page has several. */
  ariaLabel?: string;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button disabled={busy} aria-label={ariaLabel} onClick={() => setAsking(true)}>{label}</Button>;
  return (
    <span role="group" aria-label={question} className="flex flex-wrap items-center gap-2">
      <span className="text-sm font-medium">{question}</span>
      <Button autoFocus disabled={busy} onClick={() => { setAsking(false); onConfirm(); }}>{confirm}</Button>
      <Button variant="ghost" disabled={busy} onClick={() => setAsking(false)}>{cancel}</Button>
    </span>
  );
}
