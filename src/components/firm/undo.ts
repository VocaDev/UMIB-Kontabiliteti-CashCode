// "Zhbëj" for "Mirato të sigurtat" (#181): nothing is sent for UNDO_MS, so a click can be taken back
// before any entry exists. Posted entries never change (AGENTS.md), so undo means "not sent yet",
// never a reversal. A second approval sends the first one at once, so two never wait together.
export const UNDO_MS = 5_000;

type Timers = { set: (run: () => void, ms: number) => unknown; clear: (timer: unknown) => void };
const browserTimers: Timers = { set: (run, ms) => setTimeout(run, ms), clear: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>) };

export function undoable<T>(send: (items: T[]) => void, delayMs = UNDO_MS, timers: Timers = browserTimers) {
  let pending: { items: T[]; timer: unknown } | null = null;
  const take = () => {
    const items = pending?.items ?? [];
    if (pending) timers.clear(pending.timer);
    pending = null;
    return items;
  };
  const flush = () => {
    const items = take();
    if (items.length) send(items);
  };
  return {
    /** Waits delayMs, then sends. What was waiting before goes now. */
    start(items: T[]) {
      flush();
      if (items.length) pending = { items, timer: timers.set(flush, delayMs) };
    },
    /** "Zhbëj": nothing is sent; returns what was taken back. */
    undo: take,
    flush,
  };
}
