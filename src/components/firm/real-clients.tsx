"use client";

// Klientët with real clients (#226): every company where the freelance accountant is admin or accountant,
// as row security lets the user read them. Opening one makes it the open client (remembered in a cookie)
// and goes to its journal; the counts per client come with #228.
import { useT } from "@/components/shell/i18n";
import { useOpenClient } from "@/components/shell/open-client";
import { Button, StatusTag } from "@/components/ui";
import { CLIENT_SETUP_PATH } from "./client-setup-path";

export type RealClient = { id: string; name: string; nui: string; color: string; role: "admin" | "accountant"; open: boolean };

export function RealClientList({ clients }: { clients: RealClient[] }) {
  const t = useT();
  const openClient = useOpenClient();
  return (
    <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule">
      {clients.map((client) => (
        <li key={client.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3.5">
          <div className="flex min-w-0 flex-1 basis-56 items-start gap-2">
            <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: client.color }} aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-medium wrap-anywhere">{client.name}</p>
              <p className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
                {client.nui && <span>{t("client.nui", { nui: client.nui })}</span>}
                <StatusTag tone="info">{t(client.role === "admin" ? "firm.real.admin" : "firm.real.accountant")}</StatusTag>
                {client.open && <StatusTag tone="ok">{t("firm.real.isOpen")}</StatusTag>}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {/* The steps of "Klient i ri": continue them later, or invite the client's CEO (#234). */}
            <Button variant="ghost" onClick={() => openClient(client.id, CLIENT_SETUP_PATH)}>{t("firm.real.setup")}</Button>
            <Button variant={client.open ? "ghost" : "soft"} onClick={() => openClient(client.id, "/journal")}>
              {t("firm.real.open")}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
