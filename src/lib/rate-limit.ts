// A small in-memory limiter for the sign-in, sign-up and password-reset forms (#250).
//
// It lives in the memory of one server process. That is enough while Kontix runs as a single
// instance on Render; with several instances each one counts on its own, so the real limit is
// the number of instances times `max`. Supabase Auth has its own limits on top (see
// supabase/auth-email.md), and these are the app's first line of defence, not the only one.
// No new infrastructure: a restart clears the counters, which only ever makes the app more lenient.

export type LimiterOptions = {
  max: number; // how many hits are allowed inside the window
  windowMs: number;
  maxKeys?: number; // upper bound on the memory used; the oldest keys go first
};

export type Limiter = {
  // True when `key` has used up its hits and must wait.
  blocked(key: string, now?: number): boolean;
  // Counts one hit. Returns true when this hit was still allowed.
  hit(key: string, now?: number): boolean;
  // Forgets `key`, for example after a successful sign-in.
  reset(key: string): void;
  size(): number;
};

export function createLimiter({ max, windowMs, maxKeys = 5000 }: LimiterOptions): Limiter {
  const hits = new Map<string, number[]>();

  const recent = (key: string, now: number) => {
    const fresh = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
    if (fresh.length > 0) hits.set(key, fresh);
    else hits.delete(key);
    return fresh;
  };

  return {
    blocked: (key, now = Date.now()) => recent(key, now).length >= max,
    hit(key, now = Date.now()) {
      const fresh = recent(key, now);
      const allowed = fresh.length < max;
      fresh.push(now);
      // Re-insert so the Map keeps the most recently used keys last.
      hits.delete(key);
      hits.set(key, fresh);
      while (hits.size > maxKeys) hits.delete(hits.keys().next().value as string);
      return allowed;
    },
    reset: (key) => void hits.delete(key),
    size: () => hits.size,
  };
}
