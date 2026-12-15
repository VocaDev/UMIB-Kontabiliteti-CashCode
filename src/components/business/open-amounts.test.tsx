// The purchase and sales invoice lists of the own-business screens (B86: a reversed invoice).
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { PostedInvoice } from "../../modules/invoices/queries";
import { translate } from "../shell/messages";
import { PostedInvoices } from "./open-amounts";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
// Vitest runs without a config file, so it doesn't know the "@/" alias that these files use.
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));
vi.mock("@/components/ui", async () => await import("../ui"));
vi.mock("./i18n", async () => ({ formatDate: (await import("../ui")).formatDate, monthName: () => "" }));
vi.mock("./parts", async () => ({
  List: ({ children }: { children: ReactNode }) => <ul>{children}</ul>,
  Row: ({ children, aside }: { children: ReactNode; aside?: ReactNode }) => <li>{children}{aside}</li>,
  Eur: ({ value }: { value: bigint }) => <span>{String(value)}</span>,
}));

const t = (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) => translate("sq", key, vars);
const bill = (over: Partial<PostedInvoice> = {}): PostedInvoice => ({
  id: "i1", number: "F-118", issueDate: "2026-11-30", dueDate: null, grossTotal: BigInt(11800), partnerId: "p1",
  partnerName: "Metro Office Solutions", nui: null, reversal: null, ...over,
});

it("marks a reversed invoice \"Stornuar\" and links its Storno on Regjistrimet (B86)", () => {
  const html = renderToStaticMarkup(<PostedInvoices t={t} empty="" invoices={[
    bill(), bill({ id: "i2", number: "F-54", reversal: { id: "e9", entryNo: "RK-2026-0015", entryDate: "2026-12-03" } }),
  ]} />);
  expect(html.match(/Stornuar</g)).toHaveLength(1);
  expect(html).toContain('href="/journal#entry-e9"');
  expect(html).toContain("Stornuar me RK-2026-0015 më 03.12.2026");
  expect(html.indexOf("F-54")).toBeLessThan(html.indexOf("Stornuar<"));
});
