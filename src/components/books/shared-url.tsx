import type { ReactNode } from "react";
import type { MessageKey } from "@/components/shell/messages";
import type { Mode } from "@/components/shell/nav-config";
import { PlaceholderPage } from "@/components/shell/placeholder-page";
import { cookies } from "next/headers";
import { MODE_COOKIE, parseMode } from "@/components/shell/preferences";
import { getBusinessSession } from "@/modules/tenancy/queries";

/**
 * journal, chart-of-accounts and verification are in the menu of several modes, and a real page
 * takes over the URL for all of them. The real books are currently available in own-business mode, so
 * the other modes keep the placeholder until their screens are built (freelance is frozen).
 */
export async function ForModes({ modes, titleKey, children }: { modes: Mode[]; titleKey: MessageKey; children: ReactNode }) {
  const preference = (await cookies()).get(MODE_COOKIE)?.value;
  if (modes.includes(parseMode(preference))) return children;
  if (preference) return <PlaceholderPage titleKey={titleKey} />;
  const session = await getBusinessSession().catch(() => undefined);
  return session === null ? children : <PlaceholderPage titleKey={titleKey} />;
}
