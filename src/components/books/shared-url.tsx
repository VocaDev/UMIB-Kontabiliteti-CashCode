import type { ReactNode } from "react";
import { serverT } from "@/components/business/i18n";
import { NoClients } from "@/components/firm/no-clients";
import { RealBooksNote } from "@/components/firm/real-books-note";
import type { MessageKey } from "@/components/shell/messages";
import type { Mode } from "@/components/shell/nav-config";
import { PlaceholderPage } from "@/components/shell/placeholder-page";
import { readMode } from "@/components/shell/server";
import { getBusinessSession, resolveCompany } from "@/modules/tenancy/server";

type Props = { titleKey: MessageKey; children: ReactNode };

/**
 * A page of some modes only: the others read that it isn't for their role. In freelance mode a page works on
 * the open client, so without one it shows the empty state; `needsClient={false}` is for making the first.
 */
export async function ForModes({ modes, titleKey, needsClient = true, children }: Omit<Props, "children"> & {
  modes: Mode[];
  needsClient?: boolean;
  children: ReactNode | ((companyId: string) => ReactNode);
}) {
  const mode = await readMode();
  if (!modes.includes(mode)) return <PlaceholderPage titleKey={titleKey} />;
  const context = needsClient ? await resolveCompany().catch(() => null) : null;
  if (mode === "firm" && context?.status === "noCompany") return <NoClients title={(await serverT()).t(titleKey)} />;
  if (typeof children !== "function") return children;
  return children(context?.status === "ready" ? context.company.id : "");
}

// These URLs are shared by the own-business and freelance menus. In freelance mode (#226) they show the open
// client's books, the same screens as the own-business view, under a note that names the client. The screens
// answer the rest themselves (data-page.tsx): signed out, or no client yet.
export async function BooksByMode({ modes = ["business", "firm"], titleKey, children }: Props & { modes?: Mode[] }) {
  const mode = await readMode();
  if (!modes.includes(mode) && await getBusinessSession().catch(() => null)) return <PlaceholderPage titleKey={titleKey} />;
  const client = mode === "firm" ? await openRealClient() : null;
  return <>{client && <RealBooksNote company={client} />}{children}</>;
}

/** The same for a page of the freelance menu only (#236). */
export function ClientByMode(props: Props) {
  return <BooksByMode {...props} modes={["firm"]} />;
}

/** The name of the open client in freelance mode, or null when the user has none. */
export async function openRealClient() {
  const context = await resolveCompany().catch(() => null);
  return context?.status === "ready" ? context.company.name : null;
}
