import type { ReactNode } from "react";
import { DemoBooksNote, RealBooksNote } from "@/components/firm/demo-note";
import { readOpenClient } from "@/components/firm/open-client";
import type { MessageKey } from "@/components/shell/messages";
import type { Mode } from "@/components/shell/nav-config";
import { PlaceholderPage } from "@/components/shell/placeholder-page";
import { readMode } from "@/components/shell/server";
import { DEMO_COMPANY_ID } from "@/lib/demo";
import { getBusinessSession, resolveCompany } from "@/modules/tenancy/queries";

/**
 * journal, chart-of-accounts and verification are in the menu of several modes, and a real page
 * takes over the URL for all of them. Freelance demo pages can use the open client under a note
 * that says it is demo data. Other modes keep their placeholders.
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

// These URLs are shared by the own-business and freelance menus. In freelance mode with a real client
// (#226) they show that client's real books, the same screens as the own-business view, under a note.
export async function BooksByMode({ titleKey, children, demo }: {
  titleKey: MessageKey; children: ReactNode; demo: (companyId: string) => ReactNode;
}) {
  const mode = await readMode();
  if (mode === "business" || !(await getBusinessSession().catch(() => null))) return children;
  const client = mode === "firm" ? await openRealClient() : null;
  if (client) return <><RealBooksNote company={client} />{children}</>;
  return <ForModes modes={["firm"]} titleKey={titleKey}>{demo}</ForModes>;
}

// A freelance-only page (#236): the real client's books when one is open, else the demo.
export async function ClientByMode({ titleKey, children, demo }: {
  titleKey: MessageKey; children: ReactNode; demo: (companyId: string) => ReactNode;
}) {
  const client = (await readMode()) === "firm" ? await openRealClient() : null;
  if (client) return <><RealBooksNote company={client} />{children}</>;
  return <ForModes modes={["firm"]} titleKey={titleKey}>{demo}</ForModes>;
}

/** The name of the open real client in freelance mode, or null when the user has none. */
export async function openRealClient() {
  const context = await resolveCompany().catch(() => null);
  return context?.status === "ready" ? context.company.name : null;
}
