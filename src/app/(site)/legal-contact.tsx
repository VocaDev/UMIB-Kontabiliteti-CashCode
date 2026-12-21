import type { SiteT } from "./messages";

const PROJECT_PAGE = "https://github.com/VocaDev/UMIB-Kontabiliteti-CashCode/issues";

/** How to reach us while there is no contact address (#249): the public project page, with a warning about personal data. */
export function ContactText({ t }: { t: SiteT }) {
  return (
    <p>
      {t("site.legal.contact")}{" "}
      <a href={PROJECT_PAGE} className="site-text-link">{t("site.legal.contactLink")}</a>
    </p>
  );
}
