import type { ReactNode } from "react";
import type { MessageKey } from "@/components/shell/messages";
import type { Mode } from "@/components/shell/nav-config";
import { PlaceholderPage } from "@/components/shell/placeholder-page";
import { readMode } from "@/components/shell/server";

/**
 * journal, chart-of-accounts and verification are in the menu of several modes, and a real page
 * takes over the URL for all of them. Only own-business mode has its books in the demo data, so
 * the other modes keep the placeholder until their screens are built (freelance is frozen).
 */
export async function ForModes({ modes, titleKey, children }: { modes: Mode[]; titleKey: MessageKey; children: ReactNode }) {
  return modes.includes(await readMode()) ? children : <PlaceholderPage titleKey={titleKey} />;
}
