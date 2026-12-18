"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "@/components/shell/icons";
import { useI18n } from "@/components/shell/i18n";
import { computeChain } from "./chain";
import { originalEntries } from "./chain-sample";
import { euros } from "./data";
import { siteT } from "./messages";
import { SiteIcon } from "./ui-icon";

const editedEntries = originalEntries.map((entry, index) =>
  index === 1 ? { ...entry, cents: entry.cents + 1 } : entry,
);

type Chain = Awaited<ReturnType<typeof computeChain>>;

// Four entries, each with a real SHA-256 over its own data and the hash before it. Changing one cent
// breaks that entry and every one after it.
export function HashDemo({ storedChain }: { storedChain: Chain }) {
  const t = siteT(useI18n().lang);
  const [changed, setChanged] = useState<Chain>();
  const [error, setError] = useState(false);
  const revision = useRef(0);

  useEffect(() => () => { revision.current += 1; }, []);

  async function changeAmount() {
    const request = ++revision.current;
    setError(false);
    try {
      const chain = await computeChain(editedEntries);
      if (revision.current === request) setChanged(chain);
    } catch {
      if (revision.current === request) setError(true);
    }
  }

  function restore() {
    revision.current += 1;
    setChanged(undefined);
    setError(false);
  }

  const displayed = changed ?? storedChain;
  const amounts = changed ? editedEntries : originalEntries;
  const broken = displayed.some((row, index) => row.hash !== storedChain[index].hash);
  const verdict = error ? "unavailable" : broken ? "changed" : "ok";

  return (
    <div className="site-chain">
      <ol role="list">
        {originalEntries.map((entry, index) => {
          const { hash } = displayed[index];
          const diff = hash !== storedChain[index].hash;
          return (
            <li key={entry.label} data-broken={diff} style={{ "--n": Math.max(0, index - 1) } as CSSProperties}>
              <span className="site-chain-entry">
                <time dateTime={entry.date}>{entry.displayDate}</time>
                <strong>{t(entry.label)}</strong>
              </span>
              <b>{euros(BigInt(amounts[index].cents))}</b>
              <code key={hash}>{hash.slice(0, 20)}…</code>
              <span className="site-chain-state">
                {diff ? <SiteIcon name="broken" /> : <Icon name="check" />}
                {t(diff ? "site.chain.broken" : "site.chain.intact")}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="site-chain-status" data-verdict={verdict} aria-live="polite" aria-atomic="true">{t(`site.chain.${verdict}`)}</p>
      <div className="site-chain-actions">
        <button className="site-button site-button-light" type="button" onClick={changeAmount}>{t("site.chain.change")}</button>
        <button className="site-button site-button-line" type="button" onClick={restore}>{t("site.chain.restore")}</button>
      </div>
      <p className="site-caption">{t("site.chain.note")}</p>
    </div>
  );
}
