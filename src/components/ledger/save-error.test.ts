import { expect, it, vi } from "vitest";
import { saveError } from "./save-error";

const getSession = vi.hoisted(() => vi.fn());
vi.mock("../../lib/supabase/client", () => ({ createClient: () => ({ auth: { getSession } }) }));

it("only labels a failed save signed out when the session is missing", async () => {
  expect(await saveError("KX001")).toBe("KX001");
  expect(getSession).not.toHaveBeenCalled();
  getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
  expect(await saveError("failed")).toBe("signedOut");
  getSession.mockResolvedValueOnce({ data: { session: {} }, error: null });
  expect(await saveError("failed")).toBe("failed");
  getSession.mockRejectedValueOnce(new Error("offline"));
  expect(await saveError("failed")).toBe("failed");
});
