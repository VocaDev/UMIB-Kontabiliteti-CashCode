import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { siteT, type SiteKey } from "../../../messages";

const titles: SiteKey[] = [
  "site.meta.title", "site.accountants.meta.title", "site.businesses.meta.title", "site.pricing.meta.title",
  "site.legal.terms.title", "site.legal.privacy.title", "site.contact.meta.title", "site.maintenance.meta.title",
];

export async function GET(_: Request, { params }: { params: Promise<{ lang: string; card: string }> }) {
  const { lang, card } = await params;
  const key = titles.find((title) => card === title + ".png");
  if (!key || (lang !== "sq" && lang !== "en")) return new Response(null, { status: 404 });
  const logo = await readFile(join(process.cwd(), "public/logo-mark.svg"), "base64");
  return new ImageResponse(
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%",
      background: "#eef4ff", color: "#13254a", padding: 84, justifyContent: "space-between" }}>
      <div style={{ display: "flex", alignItems: "center", fontSize: 48 }}>
        {/* next/og renders a data URL directly into the PNG. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`data:image/svg+xml;base64,${logo}`} width={84} height={84} alt="" />
        Kontix
      </div>
      <div style={{ fontSize: 76, lineHeight: 1.1 }}>{siteT(lang)(key)}</div>
    </div>,
    { width: 1200, height: 630 },
  );
}
