import { headers } from "next/headers";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { NoClients } from "@/components/firm/no-clients";
import type { MessageKey } from "@/components/shell/messages";
import { readMode } from "@/components/shell/server";
import { resolveBusinessPeriod, type PeriodContext } from "@/modules/periods";
import { BUSINESS_RETURN_TO_HEADER, COMPANY_SETUP_PATH, safeNext, SIGN_IN_PATH } from "@/modules/tenancy/home";
import { resolveCompany, type CompanyContext } from "@/modules/tenancy/queries";
import { serverT } from "./i18n";
import { PageHeader } from "./parts";

type I18n = Awaited<ReturnType<typeof serverT>>;
type Props<Context> = { titleKey: MessageKey; render: (context: Context, i18n: I18n) => ReactNode | Promise<ReactNode> };
type AccessStatus = "signedOut" | "noCompany" | "noPeriod";
type Outcome<Context> = ({ status: "ready" } & Context) | { status: AccessStatus };

export function CompanyPage(props: Props<CompanyContext>) {
  return <DataPage {...props} resolve={resolveCompany} />;
}

export function PeriodPage(props: Props<PeriodContext>) {
  return <DataPage {...props} resolve={resolveBusinessPeriod} />;
}

async function DataPage<Context>({ titleKey, render, resolve }: Props<Context> & { resolve: () => Promise<Outcome<Context>> }) {
  const i18n = await serverT();
  const title = i18n.t(titleKey);
  return (
    <Suspense fallback={<><PageHeader title={title} /><p role="status">{i18n.t("data.loading")}</p></>}>
      <Content {...{ title, render, resolve, i18n }} />
    </Suspense>
  );
}

async function Content<Context>({
  title, render, resolve, i18n,
}: {
  title: string;
  render: Props<Context>["render"];
  resolve: () => Promise<Outcome<Context>>;
  i18n: I18n;
}) {
  const { t } = i18n;
  let status: AccessStatus | "error";
  try {
    const context = await resolve();
    if (context.status === "ready") return await render(context, i18n);
    status = context.status;
  } catch (error) {
    unstable_rethrow(error);
    console.error("Could not load business data", typeof error === "object" && error && "code" in error ? error.code : undefined);
    status = "error";
  }
  // In freelance mode the missing company is the first client (#357).
  if (status === "noCompany" && await readMode() === "firm") return <NoClients title={title} />;
  const next = status === "signedOut" ? safeNext((await headers()).get(BUSINESS_RETURN_TO_HEADER)) : undefined;
  const signIn = next ? { pathname: SIGN_IN_PATH, query: { next } } : SIGN_IN_PATH;
  return (
    <>
      <PageHeader title={title} />
      <p role={status === "error" ? "alert" : undefined} className={status === "error" ? "text-bad" : "text-ink-2"}>
        {t(`data.${status}`)}
        {status === "signedOut" && <> <Link className="text-link underline" href={signIn}>{t("auth.signIn.title")}</Link></>}
        {status === "noCompany" && <> <Link className="text-link underline" href={COMPANY_SETUP_PATH}>{t("company.new.cta")}</Link></>}
      </p>
    </>
  );
}
