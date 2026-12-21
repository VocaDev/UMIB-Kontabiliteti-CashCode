// Every page of the freelance mode while the accountant has no client yet (#357): what is missing, and the
// one button that starts it.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { serverT } from "../business/i18n";
import { LinkButton, Note, PageHeader } from "../business/parts";

export async function NoClients({ title }: { title: string }) {
  const { t } = await serverT();
  return (
    <>
      <PageHeader title={title} />
      <Note>{t("firm.noClients")}</Note>
      <p className="mt-4"><LinkButton href="/clients/new" variant="primary">{t("clientNew.cta")}</LinkButton></p>
    </>
  );
}
