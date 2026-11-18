import type { ReactNode } from "react";
import { DemoBooksNote, RealBooksNote } from "@/components/firm/demo-note";
import { readOpenClient } from "@/components/firm/open-client";
import type { MessageKey } from "@/components/shell/messages";
import type { Mode } from "@/components/shell/nav-config";
import { PlaceholderPage } from "@/components/shell/placeholder-page";
import { readMode } from "@/components/shell/server";
import { DEMO_COMPANY_ID } from "@/lib/demo";
import { findBooks } from "@/modules/ledger";

/**
 * journal, chart-of-accounts and verification are in the menu of several modes, and a real page
 * takes over the URL for all of them. The own business and the freelance accountant's open client
 * have their books in the demo data; the other modes keep the placeholder until their screens
 * are built. The children can be a function of the company whose books to show: the own business
 * company, or in freelance mode the open client's company, under a note that says it is demo data.
 * A page that reads the database passes realBooks. In freelance mode, when the open client's company
 * is in the database and the signed-in user can see it, its children then get that company's id as
 * a second argument and show it under a note that says the books are real (#117).
 */
export async function ForModes({
  modes,
  titleKey,
  realBooks = false,
  children,
}: {
  modes: Mode[];
  titleKey: MessageKey;
  realBooks?: boolean;
  children: ReactNode | ((companyId: string, realCompanyId?: string) => ReactNode);
}) {
  const mode = await readMode();
  if (!modes.includes(mode)) return <PlaceholderPage titleKey={titleKey} />;
  if (typeof children !== "function") return children;
  if (mode !== "firm") return children(DEMO_COMPANY_ID);
  const { companyId } = await readOpenClient();
  const real = realBooks ? await findBooks(companyId) : null;
  return (
    <>
      {real ? <RealBooksNote company={real.name} /> : <DemoBooksNote companyId={companyId} />}
      {children(companyId, real?.id)}
    </>
  );
}
