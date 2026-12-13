"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const POLL_INTERVAL_MS = 3000;
const POLL_LIMIT_MS = 3 * 60 * 1000;

export function pdfPollDecision(attempt: number): "poll" | "give up" {
  return attempt * POLL_INTERVAL_MS < POLL_LIMIT_MS ? "poll" : "give up";
}

export function PdfPollingStatus({ preparing, slow }: { preparing: string; slow: string }) {
  const router = useRouter();
  const attempts = useRef(0);
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    if (gaveUp) return;
    const interval = window.setInterval(() => {
      attempts.current += 1;
      if (pdfPollDecision(attempts.current) === "give up") {
        window.clearInterval(interval);
        setGaveUp(true);
        return;
      }
      router.refresh();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [gaveUp, router]);

  return <p role="status" aria-busy={!gaveUp} className="mb-4 text-sm text-ink-2">{gaveUp ? slow : preparing}</p>;
}
