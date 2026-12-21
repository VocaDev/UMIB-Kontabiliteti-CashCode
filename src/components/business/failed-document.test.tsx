// A document the AI couldn't read (#389): the reason, "Provo përsëri", and "Shkruaje vetë" for who may post.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { I18nProvider } from "../shell/i18n";
import { announce, DraftNotice } from "./draft-notice";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => "/documents" }));
vi.mock("../../modules/documents/actions", () => ({ retryDocument: vi.fn() }));
vi.mock("../shell/open-client", () => ({ useOpenClient: () => () => {} }));
vi.mock("@/components/ui", () => import("../ui"));
vi.mock("@/lib/money", () => import("../../lib/money"));
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));
const { FailedDocument } = await import("./failed-document");

const failed = (write?: "here" | "client", lang: "sq" | "en" = "sq") => renderToStaticMarkup(
  <I18nProvider initialLang={lang}><FailedDocument companyId="c1" id="doc1" code="pdf_encrypted" write={write} /></I18nProvider>);

it("says why and offers another try and the form with the document", () => {
  const html = failed("here");
  expect(html).toContain("PDF-ja është e mbyllur me fjalëkalim.");
  expect(html).toContain(">Provo përsëri</button>");
  expect(html).toContain('href="/expenses/new?document=doc1"');
  expect(failed("client")).toContain(">Shkruaje vetë</button>");
});

it("tells the CEO, who can't post, that the accountant can type it", () => {
  const html = failed();
  expect(html).toContain("Provo përsëri");
  expect(html).toContain("Kontabilisti juaj e sheh");
  expect(html).not.toContain("Shkruaje vetë");
  expect(failed(undefined, "en")).toContain("The PDF is protected with a password. Your accountant sees it");
});

it("draws the page's confirmation as an empty live region until \"Po\"", () => {
  expect(renderToStaticMarkup(<DraftNotice />)).toBe('<p role="status"></p>');
  expect(() => announce("U regjistrua")).not.toThrow();
  announce("");
});
