import { afterEach, describe, expect, it, vi } from "vitest";

const navigation = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => navigation }));
vi.mock("./i18n", () => ({ useT: () => (key: string) => key }));
vi.mock("react", async (importOriginal) => {
  const React = await importOriginal<typeof import("react")>();
  return {
    ...React,
    useEffect: (effect: () => void) => effect(),
    useRef: () => ({ current: null }),
  };
});

import { ShortcutList } from "./shortcut-list";
import type { Mode } from "./nav-config";

class TestElement {
  constructor(private readonly editable = false) {}

  closest() {
    return this.editable ? this : null;
  }
}

function setup(mode: Mode = "firm") {
  let handler: EventListener | undefined;
  let dialogOpen = false;
  vi.stubGlobal("Element", TestElement);
  vi.stubGlobal("document", {
    addEventListener: (_type: string, listener: EventListener) => { handler = listener; },
    removeEventListener: vi.fn(),
    querySelector: (selector: string) =>
      selector === 'dialog[open], [role="dialog"], [role="alertdialog"]' && dialogOpen ? {} : null,
  });
  ShortcutList({ mode, drawerOpen: false });

  return {
    dispatch(key: string, target: object | null = null) {
      const event = {
        key,
        target,
        defaultPrevented: false,
        isComposing: false,
        repeat: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        preventDefault() { this.defaultPrevented = true; },
      };
      handler?.(event as unknown as KeyboardEvent);
      return event;
    },
    setDialogOpen(open: boolean) { dialogOpen = open; },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  navigation.push.mockClear();
});

describe("ShortcutList key handler", () => {
  it.each([
    ["h", "/clients"],
    ["a", "/approve"],
    ["j", "/journal"],
    ["i", "/invoices"],
    ["b", "/reconciliation"],
    ["t", "/vat"],
    ["r", "/reports"],
  ])("navigates to %s's firm destination after G", (key, route) => {
    const { dispatch } = setup();

    dispatch("g");
    const event = dispatch(key);

    expect(event.defaultPrevented).toBe(true);
    expect(navigation.push).toHaveBeenCalledExactlyOnceWith(route);
  });

  it("does not navigate when G is typed in an editable field", () => {
    const { dispatch } = setup();

    dispatch("g", new TestElement(true));
    dispatch("j");

    expect(navigation.push).not.toHaveBeenCalled();
  });

  it("blocks shortcuts while a dialog is open", () => {
    const { dispatch, setDialogOpen } = setup();
    setDialogOpen(true);

    dispatch("g");
    const navigationKey = dispatch("j");
    const helpKey = dispatch("?");

    expect(navigationKey.defaultPrevented).toBe(false);
    expect(helpKey.defaultPrevented).toBe(false);
    expect(navigation.push).not.toHaveBeenCalled();
  });

  it("does not open a page outside the admin menu", () => {
    const { dispatch } = setup("admin");

    dispatch("g");
    const event = dispatch("j");

    expect(event.defaultPrevented).toBe(false);
    expect(navigation.push).not.toHaveBeenCalled();
  });
});