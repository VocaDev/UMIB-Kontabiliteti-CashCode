import type { ReactNode } from "react";

export type Tone = "neutral" | "ok" | "warn" | "bad" | "info";

// The dot carries the colour; the word stays in a calm ink so a column of tags does not shout.
// The label is always text, so the status never depends on colour alone.
const DOTS: Record<Tone, string> = {
  neutral: "bg-ink-3",
  ok: "bg-ok",
  warn: "bg-warn",
  bad: "bg-bad",
  info: "bg-link",
};

const TEXT: Record<Tone, string> = {
  neutral: "text-ink-2",
  ok: "text-ink-2",
  warn: "text-ink-2",
  bad: "text-bad",
  info: "text-ink-2",
};

export function StatusTag({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap text-[13px] font-medium ${TEXT[tone]}`}>
      <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOTS[tone]}`} />
      {children}
    </span>
  );
}
