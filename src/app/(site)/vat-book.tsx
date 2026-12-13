import { formatMoney } from "@/lib/money";
import { euros, vatBook } from "./data";
import type { SiteT } from "./messages";

export function VatBook({ t }: { t: SiteT }) {
  return (
    <div className="site-vatbook">
      <h3 id="site-vatbook-title">{t("site.vatbook.title")}</h3>
      <p id="site-vatbook-caption" className="site-caption">{t("site.vatbook.caption")}</p>
      <table aria-labelledby="site-vatbook-title" aria-describedby="site-vatbook-caption">
        <thead>
          <tr>
            <th scope="col" className="site-vatbook-date">{t("site.views.date")}</th>
            <th scope="col">{t("site.vatbook.invoice")}</th>
            <th scope="col" className="site-vatbook-buyer">{t("site.vatbook.buyer")}</th>
            <th scope="col" className="site-vatbook-money">{t("site.vatbook.net")}</th>
            <th scope="col" className="site-vatbook-money">{t("site.vatbook.vat")}</th>
          </tr>
        </thead>
        <tbody>
          {vatBook.rows.map((row) => (
            <tr key={row.number}>
              <td className="site-vatbook-date">{row.date}</td>
              <th scope="row">
                <span className="site-vatbook-number">{row.number}</span>
                <span className="site-vatbook-stacked-buyer">{row.buyer}</span>
              </th>
              <td className="site-vatbook-buyer">{row.buyer}</td>
              <td className="site-vatbook-money">{formatMoney(BigInt(row.net))}</td>
              <td className="site-vatbook-money">{formatMoney(BigInt(row.vat))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td className="site-vatbook-date" />
            <th scope="row">{t("site.total")}</th>
            <td className="site-vatbook-buyer" />
            {[vatBook.net, vatBook.sales].map((amount) => (
              <td key={amount} className="site-vatbook-money">
                <span className="site-ruled">
                  {formatMoney(BigInt(amount))}<span className="site-double" aria-hidden="true" />
                </span>
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      <dl className="site-vatbook-breakdown">
        <div><dt>{t("site.vatbook.sales")}</dt><dd>{euros(BigInt(vatBook.sales))}</dd></div>
        <div><dt>{t("site.vatbook.purchases")}</dt><dd>{euros(BigInt(-vatBook.purchases))}</dd></div>
        <div className="site-vatbook-due"><dt>{t("site.vatbook.due")}</dt><dd>{euros(BigInt(vatBook.due))}</dd></div>
      </dl>
      <p className="site-caption">{t("site.vatbook.deadline")}</p>
    </div>
  );
}
