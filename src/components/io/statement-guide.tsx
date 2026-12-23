// What a bank statement file needs (B87), shown before the file is chosen, so a first-time user
// doesn't have to guess. The column names are the ones the parser knows
// (services/ai/kontix_ai/imports/bank.py, COLUMNS); the sample is public/ekstrakt-shembull.csv,
// which a Python test reads with that parser.
import { useT } from "../shell/i18n";

export const SAMPLE_CSV = "/ekstrakt-shembull.csv";

// The sample file's own content: header names and cells are what the file holds, in any language.
const SAMPLE = [
  ["Data", "Përshkrimi", "Shuma", "Gjendja"],
  ["02.12.2026", "Arkëtim SH-2026-0001", "118.00", "1118.00"],
  ["03.12.2026", "Qiraja dhjetor", "-300.00", "818.00"],
  ["04.12.2026", "Komision bankar", "-1.50", "816.50"],
];

export function StatementGuide() {
  const t = useT();
  const [header, ...rows] = SAMPLE;
  return (
    <section aria-labelledby="statement-guide" className="flex flex-col gap-2 rounded-(--r-lg) border border-rule-2 p-4 text-sm">
      <h2 id="statement-guide" className="font-medium">{t("io.guide.title")}</h2>
      <p><span className="font-medium">{t("io.guide.required")}</span> {t("io.guide.requiredCols")}</p>
      <p className="text-ink-2"><span className="font-medium">{t("io.guide.optional")}</span> {t("io.guide.optionalCols")}</p>
      <div className="overflow-x-auto">
        <table className="text-xs">
          <caption className="pb-1 text-left text-ink-3">{t("io.guide.sample")}</caption>
          <thead>
            <tr>{header.map((cell) => <th key={cell} scope="col" className="px-2 py-1 text-left font-medium">{cell}</th>)}</tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.map((row) => (
              <tr key={row[0]} className="border-t border-rule">
                {row.map((cell, i) => <td key={i} className={`px-2 py-1 ${i >= 2 ? "text-right" : ""}`}>{cell}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-ink-2">{t("io.guide.rules")}</p>
      <a href={SAMPLE_CSV} download className="self-start font-medium text-link underline">{t("io.guide.download")}</a>
    </section>
  );
}
