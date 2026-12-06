import { describe, expect, it } from "vitest";
import { createLimiter } from "./rate-limit";

describe("createLimiter", () => {
  it("refuses once max hits are used inside the window", () => {
    const limiter = createLimiter({ max: 5, windowMs: 60_000 });
    for (let i = 0; i < 5; i++) {
      expect(limiter.blocked("a", i)).toBe(false);
      limiter.hit("a", i);
    }
    expect(limiter.blocked("a", 6)).toBe(true);
  });

  it("lets the key through again when the window has passed", () => {
    const limiter = createLimiter({ max: 2, windowMs: 1000 });
    limiter.hit("a", 0);
    limiter.hit("a", 100);
    expect(limiter.blocked("a", 500)).toBe(true);
    expect(limiter.blocked("a", 1001)).toBe(false);
  });

  it("counts keys separately and reset forgets one", () => {
    const limiter = createLimiter({ max: 1, windowMs: 1000 });
    limiter.hit("a", 0);
    expect(limiter.blocked("a", 1)).toBe(true);
    expect(limiter.blocked("b", 1)).toBe(false);
    limiter.reset("a");
    expect(limiter.blocked("a", 2)).toBe(false);
  });

  it("hit says whether the hit was still allowed", () => {
    const limiter = createLimiter({ max: 2, windowMs: 1000 });
    expect([limiter.hit("a", 0), limiter.hit("a", 1), limiter.hit("a", 2)]).toEqual([true, true, false]);
  });

  it("keeps memory bounded", () => {
    const limiter = createLimiter({ max: 1, windowMs: 1000, maxKeys: 3 });
    for (let i = 0; i < 10; i++) limiter.hit(`k${i}`, i);
    expect(limiter.size()).toBe(3);
    expect(limiter.blocked("k0", 10)).toBe(false);
    expect(limiter.blocked("k9", 10)).toBe(true);
  });
});
