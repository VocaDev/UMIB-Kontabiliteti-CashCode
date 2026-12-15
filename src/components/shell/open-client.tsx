"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext } from "react";

// Lets a page open a client: it becomes the open client in the top bar and in the cookie.
export const OpenClientContext = createContext<((clientId: string) => void) | null>(null);

/** Returns a function that opens the client and goes to a page of its books (Puna e sotme by default). */
export function useOpenClient() {
  const router = useRouter();
  const setClient = useContext(OpenClientContext);
  if (!setClient) throw new Error("useOpenClient() must be used inside <AppShell>");
  return (clientId: string, href = "/today") => {
    setClient(clientId);
    router.push(href);
    // As in the client switcher: the layout's months are the open client's, so render it again.
    router.refresh();
  };
}
