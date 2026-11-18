import type { ReactNode } from "react";
import { DemoBooksNote } from "@/components/firm/demo-note";
import { readOpenClient } from "@/components/firm/open-client";
import type { MessageKey } from "@/components/shell/messages";
import type { Mode } from "@/components/shell/nav-config";
import { PlaceholderPage } from "@/components/shell/placeholder-page";
import { readMode } from "@/components/shell/server";
import { DEMO_COMPANY_ID } from "@/lib/demo";

/**
 * journal, chart-of-accounts and verification are in the menu of several modes, and a real page
 * takes over the URL for all of them. The own business and the freelance accountant's open client
 * have their books in the demo data; the other modes keep the placeholder until their screens
 * are built. The children can be a function of the company whose books to show: the own business
 * company, or in freelance mode the open client's company, under a note that says it is demo data.
 */
export async function ForModes({
  modes,
  titleKey,
  children,
}: {
  modes: Mode[];
  titleKey: MessageKey;
  children: ReactNode | ((companyId: string) => ReactNode);
}) {
  const mode = await readMode();
  if (!modes.includes(mode)) return <PlaceholderPage titleKey={titleKey} />;
  if (typeof children !== "function") return children;
  if (mode !== "firm") return children(DEMO_COMPANY_ID);
  const { companyId } = await readOpenClient();
  return (
    <>
      <DemoBooksNote companyId={companyId} />
      {children(companyId)}
    </>
  );
}
