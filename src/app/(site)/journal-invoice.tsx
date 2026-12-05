import { entryLines, euros, invoice, type EntryCategory } from "./data";
import type { SiteT } from "./messages";

export function JournalInvoice({ t, category = "electricity" }: { t: SiteT; category?: EntryCategory }) {
  return (
    <table className="site-journal-invoice">
      <thead>
        <tr>
          <th scope="col">{t("site.views.account")}</th>
          <th scope="col">{t("site.views.debit")}</th>
          <th scope="col">{t("site.views.credit")}</th>
        </tr>
      </thead>
      <tbody>
        {entryLines(category).map((line) => (
          <tr key={line.code}>
            <th scope="row"><span>{line.code}</span> {t(line.name)}</th>
            <td>{euros(line.debit)}</td>
            <td>{euros(line.credit)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">{t("site.total")}</th>
          {["debit", "credit"].map((column) => (
            <td key={column}><span className="site-ruled site-money">{euros(invoice.total)}<span className="site-double" aria-hidden="true" /></span></td>
          ))}
        </tr>
      </tfoot>
    </table>
  );
}
