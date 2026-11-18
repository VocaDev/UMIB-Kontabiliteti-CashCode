import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { readClientId, readMode } from "@/components/shell/server";

// Every page in the (app) group is shown inside the app frame.
export default async function ShellLayout({ children }: { children: ReactNode }) {
  return <AppShell initialMode={await readMode()} initialClientId={await readClientId()}>{children}</AppShell>;
}
