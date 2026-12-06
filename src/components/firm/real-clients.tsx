"use client";

// Klientët with real clients (#226): every company where the freelance accountant is admin or accountant,
// as row security lets the user read them. Opening one makes it the open client (remembered in a cookie)
// and goes to its journal; the counts per client come with #228.
import { useT } from "@/components/shell/i18n";
import { useOpenClient } from "@/components/shell/open-client";
import { Button, StatusTag } from "@/components/ui";

export type RealClient = { id: string; name: string; nui: string; color: string; role: "admin" | "accountant"; open: boolean };

export function RealClientList({ clients }: { clients: RealClient[] }) {
  const t = useT();
  const openClient = useOpenClient();
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {clients.map((client) => (
        <li key={client.id} className="flex min-w-0 flex-col gap-3 rounded-(--r-lg) border border-rule p-4">
          <div className="flex min-w-0 items-start gap-2">
            <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: client.color }} aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-medium wrap-anywhere">{client.name}</p>
              {client.nui && <p className="text-sm text-ink-2">{t("client.nui", { nui: client.nui })}</p>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusTag tone="info">{t(client.role === "admin" ? "firm.real.admin" : "firm.real.accountant")}</StatusTag>
            {client.open && <StatusTag tone="ok">{t("firm.real.isOpen")}</StatusTag>}
          </div>
          <div>
            <Button variant={client.open ? "ghost" : "primary"} onClick={() => openClient(client.id, "/journal")}>
              {t("firm.real.open")}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
