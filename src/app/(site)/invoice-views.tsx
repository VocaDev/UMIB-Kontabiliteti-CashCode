import { euros, invoice } from "./data";
import { InvoiceTabs } from "./invoice-tabs";
import { JournalInvoice } from "./journal-invoice";
import type { SiteT } from "./messages";

function OwnerInvoice({ t }: { t: SiteT }) {
  const details = [
    [t("site.views.supplier"), invoice.supplier],
    [t("site.views.for"), t("site.views.item")],
    [t("site.views.vat"), euros(invoice.vat)],
    [t("site.views.date"), invoice.date],
    [t("site.views.status"), t("site.views.due")],
  ];

  return (
    <div className="site-owner-invoice">
      <p className="site-invoice-total">
        <span>{t("site.total")}</span>
        <strong className="site-money">{euros(invoice.total)}</strong>
      </p>
      <dl>
        {details.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
    </div>
  );
}

export function InvoiceViews({ t }: { t: SiteT }) {
  return (
    <section className="site-section site-mist" id="dy-pamje" aria-labelledby="site-views-title">
      <div className="site-wrap site-views-layout" data-site-reveal>
        <div className="site-section-intro">
          <h2 id="site-views-title">{t("site.views.title")}</h2>
          <p>{t("site.views.lead")}</p>
        </div>
        <InvoiceTabs owner={<OwnerInvoice t={t} />} accountant={<JournalInvoice t={t} />} />
      </div>
    </section>
  );
}
