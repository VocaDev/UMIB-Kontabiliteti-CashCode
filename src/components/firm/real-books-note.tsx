import { serverT } from "@/components/business/i18n";
import { Note } from "@/components/business/parts";

/** Above the books in freelance mode (#226): whose books these are, so nobody works in the wrong client. */
export async function RealBooksNote({ company }: { company: string }) {
  const { t } = await serverT();
  return <div className="mb-3"><Note>{t("firm.realBooks", { company })}</Note></div>;
}
