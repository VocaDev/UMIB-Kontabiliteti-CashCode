import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNDO_MS, undoable } from "./undo";

// "Zhbëj" (#181): nothing reaches approve_drafts for 5 seconds, so undo means "never sent".
let sent: string[][];
beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
});
afterEach(() => vi.useRealTimers());

describe("undoable", () => {
  it("sends once, after 5 seconds, and not before", () => {
    const queue = undoable<string>((ids) => sent.push(ids));
    queue.start(["a", "b"]);
    vi.advanceTimersByTime(UNDO_MS - 1);
    expect(sent).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(sent).toEqual([["a", "b"]]);
    vi.advanceTimersByTime(UNDO_MS * 3);
    expect(sent).toEqual([["a", "b"]]);
  });

  it("undo within the 5 seconds sends nothing, ever, and gives back what was taken", () => {
    const queue = undoable<string>((ids) => sent.push(ids));
    queue.start(["a"]);
    vi.advanceTimersByTime(UNDO_MS - 100);
    expect(queue.undo()).toEqual(["a"]);
    vi.advanceTimersByTime(UNDO_MS * 3);
    expect(sent).toEqual([]);
  });

  it("a second approval sends the first one at once, so each id is sent once", () => {
    const queue = undoable<string>((ids) => sent.push(ids));
    queue.start(["a"]);
    queue.start(["b"]);
    expect(sent).toEqual([["a"]]);
    vi.advanceTimersByTime(UNDO_MS);
    expect(sent).toEqual([["a"], ["b"]]);
  });

  it("undo after the send has nothing to take back", () => {
    const queue = undoable<string>((ids) => sent.push(ids));
    queue.start(["a"]);
    vi.advanceTimersByTime(UNDO_MS);
    expect(queue.undo()).toEqual([]);
    expect(sent).toEqual([["a"]]);
  });
});
