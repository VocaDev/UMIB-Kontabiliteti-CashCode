import { serverT } from "@/components/business/i18n";

/** Above the books in freelance mode (#226): whose books these are, so nobody works in the wrong client. */
export async function RealBooksNote({ company }: { company: string }) {
  const { t } = await serverT();
  // "Sh.p.k." brings its own full stop.
  return <p className="mb-2 text-[13px] text-ink-2">{t("firm.realBooks", { company: company.replace(/\.$/, "") })}</p>;
}
