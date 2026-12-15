import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { getVerification } from "../../modules/audit/queries";
import type { T } from "../business/i18n";
import { OwnerVerificationScreen } from "../ceo/verification";
import { I18nProvider } from "../shell/i18n";
import { translate, type Lang } from "../shell/messages";
import { checkedCount, runTime } from "./chain-check";
import { VerificationScreen } from "./verification";

vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));
vi.mock("@/components/shell/messages", async () => await import("../shell/messages"));
vi.mock("@/components/shell/server", () => ({ readLang: () => "sq" }));
vi.mock("@/components/ui", async () => await import("../ui"));
vi.mock("@/lib/money", async () => await import("../../lib/money"));
vi.mock("@/lib/demo", () => ({ getHashChain: vi.fn() }));
vi.mock("@/components/business/i18n", async () => await import("../business/i18n"));
vi.mock("@/components/business/parts", async () => await import("../business/parts"));
vi.mock("@/components/business/data-page", () => ({ CompanyPage: () => null }));
vi.mock("../business/data-page", () => ({ CompanyPage: () => null }));
vi.mock("@/modules/audit", async () => await import("../../modules/audit/queries"));
vi.mock("../../modules/audit/queries", () => ({ getVerification: vi.fn() }));
vi.mock("../../modules/audit/owner-queries", () => ({ getOwnerHashedEntry: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const chain = ["1", "2", "3"].map((seq) => ({
  seq, entry_no: `RK-${seq}`, entry_date: "2026-12-01", hash: "b".repeat(64), prev_hash: "a".repeat(64),
}));

type Screen = () => ReactElement<{ render: (context: unknown, i18n: { lang: Lang; t: T }) => Promise<ReactNode> }>;
async function render(screen: unknown, lang: Lang) {
  const content = await (screen as Screen)().props.render({}, { lang, t: (key, vars) => translate(lang, key, vars) });
  return renderToStaticMarkup(<I18nProvider initialLang={lang}>{content}</I18nProvider>);
}

describe.each([["business and firm", VerificationScreen], ["CEO", OwnerVerificationScreen]])("the last check on the %s screen", (_name, screen) => {
  it.each(["sq", "en"] as const)("shows its time, its result and the entries checked in %s", async (lang) => {
    vi.useFakeTimers({ now: new Date("2026-12-15T13:03:12Z") });
    try {
      vi.mocked(getVerification).mockResolvedValue({ chain, result: { status: "valid" } });
      const html = await render(screen, lang);
      expect(html).toContain(lang === "sq" ? "Kontrolluar më" : "Checked at");
      expect(html).toContain(runTime(lang).label);
      expect(html).toContain(lang === "sq" ? "Regjistrime të kontrolluara: 3" : "Entries checked: 3");
      expect(html).toContain(translate(lang, "ceo.verify.valid"));
      expect(html).toContain(translate(lang, "data.verifyValid"));
      expect(html).toContain(`>${translate(lang, "books.verify.now")}</button>`);
    } finally {
      vi.useRealTimers();
    }
  });

  it("counts up to the first mismatch when the chain is broken", async () => {
    vi.mocked(getVerification).mockResolvedValue({ chain, result: { status: "broken", seq: "2" } });
    const html = await render(screen, "sq");
    expect(html).toContain("Regjistrime të kontrolluara: 2");
    expect(html).toContain("Mospërputhje në zinxhir");
    expect(html).toContain(translate("sq", "data.verifyBroken", { seq: "2" }));
  });

  it("shows no time and no count when the check could not run", async () => {
    vi.mocked(getVerification).mockResolvedValue({ chain, result: { status: "error" } });
    const html = await render(screen, "sq");
    expect(html).toContain('role="alert"');
    expect(html).not.toContain("Regjistrime të kontrolluara");
  });

  it("says so when there is nothing to check", async () => {
    vi.mocked(getVerification).mockResolvedValue({ chain: [], result: { status: "empty" } });
    const html = await render(screen, "sq");
    expect(html).toContain("Regjistrime të kontrolluara: 0");
    expect(html).toContain(translate("sq", "data.verifyEmpty"));
  });
});

it("gives two runs in one minute different times, in Kosovo time", () => {
  const [first, second] = ["2026-12-15T13:03:12Z", "2026-12-15T13:03:15Z"].map((at) => runTime("en", new Date(at)).label);
  expect(first).toContain("14:03:12");
  expect(second).not.toBe(first);
});

it("compares long sequences as numbers", () => {
  expect(checkedCount([{ seq: "9" }, { seq: "10" }, { seq: "11" }], { status: "broken", seq: "10" })).toBe(2);
});
