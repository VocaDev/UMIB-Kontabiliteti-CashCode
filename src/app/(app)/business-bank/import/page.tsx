import Link from "next/link";
import { pageMetadata, serverT } from "@/components/business/i18n";
import { PageHeader } from "@/components/business/parts";
import { ImportFlow } from "@/components/io/import-flow";
import { DEMO_COMPANY_ID as COMPANY } from "@/lib/demo";
import { getBankAccounts } from "@/modules/io";
import { SIGN_IN_PATH } from "@/modules/tenancy";

export const generateMetadata = () => pageMetadata("io.title.bank_statement");

// "Importo ekstraktin" on Banka (#124). TODO(#109): the company comes from the signed-in user.
export default async function BankImportPage() {
  const { t } = await serverT();
  const accounts = await getBankAccounts(COMPANY);
  return (
    <>
      <PageHeader title={t("io.title.bank_statement")} lede={t("io.lede.bank_statement")} />
      {accounts ? (
        <ImportFlow kind="bank_statement" companyId={COMPANY} bankAccounts={accounts} backHref="/business-bank" />
      ) : (
        <p className="text-ink-2">
          {t("io.signedOut")}{" "}
          <Link href={SIGN_IN_PATH} className="font-medium text-link underline">
            {t("auth.signIn.submit")}
          </Link>
        </p>
      )}
    </>
  );
}
