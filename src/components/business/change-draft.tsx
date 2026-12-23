// "Ndrysho" on one AI draft (#214), for the open company on Dokumentet and for any client on Për miratim (#330):
// the plain form for a bill, the day's totals for a Z report. A draft that was answered, another company's, or one
// the forms can't hold gets the same sentence, with the way back.
import Link from "next/link";
import { getDraftToChange } from "@/modules/documents/change";
import { changeDraft } from "@/modules/documents/change-actions";
import { todayInKosovo } from "@/modules/invoices/payment";
import type { CompanyContext } from "@/modules/tenancy/queries";
import { getZReportToBook } from "@/modules/z-reports/queries";
import { DraftChangeForm } from "./draft-change";
import type { T } from "./i18n";
import { ZReportForm } from "./z-report-form";

export async function ChangeDraft({ context, draftId, backHref, backLabel, doneHref = backHref, t }: {
  context: CompanyContext; draftId: string; backHref: string; backLabel: string;
  /** Where a booked Z report leads: its draft is gone. */
  doneHref?: string; t: T;
}) {
  const found = await getDraftToChange(context, draftId);
  if (found) return <DraftChangeForm draft={found.draft} data={found.form} changeDraft={changeDraft} backHref={backHref} />;
  const z = context.role === "owner" ? null : await getZReportToBook(context, draftId);
  if (z) {
    return <>
      <p className="mb-4 max-w-2xl text-ink-2">{t("business.documents.zReport.check")}</p>
      <ZReportForm companyId={context.company.id} registered={context.company.vat_registered} today={todayInKosovo()}
        data={z.data} read={z.read} backHref={doneHref} />
    </>;
  }
  return <p className="text-ink-2">{t("business.documents.change.none")}{" "}
    <Link href={backHref} className="text-link underline">{backLabel}</Link></p>;
}
