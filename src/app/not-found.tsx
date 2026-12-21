import Link from "next/link";
import { pageMetadata, serverT } from "@/components/business/i18n";
import { LogoMark } from "@/components/shell/icons";
import { NotFoundPage } from "@/components/shell/not-found-page";
import "@/components/shell/shell.css";

export const generateMetadata = () => pageMetadata("state.notFound.title");

// An address that has no page (#302). It answers with a real 404, so it is outside the app frame, whose
// loading state is sent first with a 200.
export default async function RootNotFound() {
  const { t } = await serverT();
  return (
    <main className="flex min-h-dvh flex-1 flex-col justify-center gap-8 bg-bg px-6 py-16 text-ink sm:items-center">
      <div className="w-full max-w-lg">
        <Link href="/" className="mb-8 inline-flex min-h-11 items-center gap-2.5 text-[17px] font-semibold">
          <LogoMark />
          {t("app.name")}
        </Link>
        <NotFoundPage />
      </div>
    </main>
  );
}
