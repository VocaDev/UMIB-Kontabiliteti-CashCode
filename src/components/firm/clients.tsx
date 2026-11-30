// Klientët: the freelance accountant's home. Every client with what needs attention.
import { formatDate, monthName, serverT } from "@/components/business/i18n";
import { DisabledActions, LinkButton, Note, PageHeader } from "@/components/business/parts";
import { CLIENTS } from "@/components/shell/mock-data";
import { DEMO_PERIOD, DEMO_TODAY, FIRM_CLIENT_COUNT, daysBetween, getFirmClients, needsAction } from "@/lib/demo";
import { formatMoney } from "@/lib/money";
import { ClientList, type ClientCard } from "./client-list";

export async function ClientsScreen() {
  const { t } = await serverT();
  const clients = await getFirmClients();
  const month = monthName(t, DEMO_PERIOD);

  const cards: ClientCard[] = clients.flatMap((client) => {
    const identity = CLIENTS.find((c) => c.id === client.id);
    if (!identity) return [];
    return [
      {
        id: client.id,
        name: identity.name,
        nui: identity.nui,
        color: identity.color,
        who: client.who,
        mine: client.mine,
        deadlineKind: client.deadline.kind,
        deadlineDate: formatDate(client.deadline.date),
        days: daysBetween(DEMO_TODAY, client.deadline.date),
        vatFiled: client.vatFiled,
        vatDue: formatMoney(client.vatDue),
        unreconciled: client.unreconciled,
        newDocuments: client.newDocuments,
        left: client.left,
        needsAction: needsAction(client),
      },
    ];
  });

  return (
    <>
      <PageHeader title={t("nav.clients")} lede={t("firm.clients.lede", { count: FIRM_CLIENT_COUNT, due: cards.filter((c) => c.needsAction).length })}>
        <DisabledActions labels={[t("firm.clients.new")]} reason={t("business.reason.database")} />
      </PageHeader>
      <ClientList cards={cards} month={month} />
      <Note>{t("firm.clients.demo", { shown: cards.length, count: FIRM_CLIENT_COUNT })}</Note>
      <p className="mt-3 text-sm">
        <LinkButton href="/documents">{t("nav.documents")}</LinkButton>
      </p>
    </>
  );
}
