import type { ReactNode } from "react";
import { DemoBooksNote } from "@/components/firm/demo-note";
import { readOpenClient } from "@/components/firm/open-client";
import type { MessageKey } from "@/components/shell/messages";
import type { Mode } from "@/components/shell/nav-config";
import { PlaceholderPage } from "@/components/shell/placeholder-page";
import { readMode } from "@/components/shell/server";
import { DEMO_COMPANY_ID } from "@/lib/demo";
import { getBusinessSession } from "@/modules/tenancy/queries";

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

// These URLs are shared by the own-business and freelance menus.
export async function BooksByMode({ titleKey, children, demo }: {
  titleKey: MessageKey; children: ReactNode; demo: (companyId: string) => ReactNode;
}) {
  const mode = await readMode();
  if (mode === "business" || !(await getBusinessSession().catch(() => null))) return children;
  return <ForModes modes={["firm"]} titleKey={titleKey}>{demo}</ForModes>;
}
