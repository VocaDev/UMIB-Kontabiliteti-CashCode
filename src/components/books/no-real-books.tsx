// A page that writes to the books, in freelance mode with no real client: the sample books are not in the database.
import { serverT } from "@/components/business/i18n";
import { LinkButton, Note, PageHeader } from "@/components/business/parts";
import type { MessageKey } from "@/components/shell/messages";

export async function NoRealBooks({ titleKey }: { titleKey: MessageKey }) {
  const { t } = await serverT();
  return <>
    <PageHeader title={t(titleKey)} />
    <Note>{t("ledger.new.noBooks")}</Note>
    <p className="mt-3"><LinkButton href="/clients">{t("nav.clients")}</LinkButton></p>
  </>;
}
