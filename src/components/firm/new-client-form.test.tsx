// "Klient i ri", step 1 (#234): a client that was just added is the one the whole frame shows.
import { beforeEach, describe, expect, it, vi } from "vitest";

let answer: unknown;
const addClient = vi.fn(async () => {
  if (answer instanceof Error) throw answer;
  return answer;
});
vi.mock("@/modules/tenancy/client-actions", () => ({ addClient }));
vi.mock("@/modules/tenancy", () => ({ BUSINESS_KINDS: [] }));
vi.mock("@/components/shell/i18n", () => ({ useT: () => (key: string) => key }));
vi.mock("@/components/shell/open-client", () => ({ useOpenClient: () => () => {} }));
vi.mock("@/components/ui", () => ({}));

const { addAndOpen, CLIENT_SETUP_PATH } = await import("./new-client-form");
const openClient = vi.fn();

beforeEach(() => vi.clearAllMocks());

describe("addAndOpen", () => {
  it("opens the new client in the frame, on the page of its steps", async () => {
    answer = { ok: true, companyId: "c-new" };
    const input = new FormData();
    expect(await addAndOpen(input, openClient)).toEqual(answer);
    expect(addClient).toHaveBeenCalledWith(input);
    expect(openClient).toHaveBeenCalledExactlyOnceWith("c-new", CLIENT_SETUP_PATH);
  });

  it("leaves the open client alone when nothing was added", async () => {
    answer = { ok: false, code: "invalid", fields: { name: "company.err.name" } };
    expect(await addAndOpen(new FormData(), openClient)).toEqual(answer);
    answer = new Error("offline");
    expect(await addAndOpen(new FormData(), openClient)).toEqual({ ok: false, code: "failed" });
    expect(openClient).not.toHaveBeenCalled();
  });
});
