import Link from "next/link";
import { serverT } from "@/components/business/i18n";
import { buttonClass } from "@/components/ui";

/** The 404 of the app (#302), in the user's language. "/" takes a signed-in user to the home of their mode. */
export async function NotFoundPage() {
  const { t } = await serverT();
  return (
    <div className="flex max-w-lg flex-col items-start gap-3">
      <h1 className="shell-title">{t("state.notFound.title")}</h1>
      <p className="text-ink-2">{t("state.notFound.body")}</p>
      <Link href="/" className={buttonClass("primary")}>{t("state.notFound.home")}</Link>
    </div>
  );
}
