"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "@/components/shell/icons";
import { useI18n } from "@/components/shell/i18n";
import { computeChain } from "./chain";
import { originalEntries } from "./chain-sample";
import { euros } from "./data";
import { siteT, type SiteT } from "./messages";
import { SiteIcon } from "./ui-icon";

const editedEntries = originalEntries.map((entry, index) =>
  index === 1 ? { ...entry, cents: entry.cents + 1 } : entry,
);

type Chain = Awaited<ReturnType<typeof computeChain>>;

function shortHash(hash: string) {
  return `${hash.slice(0, 16)}…`;
}

function ChainHashes({ t, row, className = "" }: { t: SiteT; row: Chain[number]; className?: string }) {
  return (
    <dl className={`site-chain-hashes ${className}`}>
      <div><dt>{t("site.chain.hash")}</dt><dd><code>{shortHash(row.hash)}</code></dd></div>
      <div><dt>{t("site.chain.previous")}</dt><dd><code>{shortHash(row.previousHash)}</code></dd></div>
    </dl>
  );
}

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
      <div className="site-chain-actions">
        <button className="site-action site-action-light" type="button" onClick={changeAmount}>
          {t("site.chain.change")}
        </button>
        <button className="site-action" type="button" onClick={restore}>
          {t("site.chain.restore")}
        </button>
      </div>
      <p className="site-chain-status" data-verdict={verdict} aria-live="polite" aria-atomic="true">
        {verdict === "ok" ? <Icon name="check" /> : <SiteIcon name="broken" />}
        <span>{t(`site.chain.${verdict}`)}</span>
      </p>
      <ol className="site-chain-list" role="list">
        {originalEntries.map((entry, index) => {
          const row = displayed[index];
          const diff = row.hash !== storedChain[index].hash;
          return (
            <li className="site-chain-row" key={entry.label} data-broken={diff}
              style={{ "--chain-delay": `${Math.max(0, index - 1) * 75}ms` } as CSSProperties}>
              <div className="site-chain-entry">
                <span>{t("site.chain.entry")} {index + 1} · <time dateTime={entry.date}>{entry.displayDate}</time></span>
                <strong>{t(entry.label)}</strong>
              </div>
              <strong className="site-money site-chain-amount">{euros(BigInt(amounts[index].cents))}</strong>
              <span className="site-chain-integrity">
                {diff
                  ? <><SiteIcon name="broken" />{t("site.chain.broken")}</>
                  : <><Icon name="check" />{t("site.chain.intact")}</>}
              </span>
              <ChainHashes t={t} row={row} className="site-chain-hashes-wide" />
              <details className="site-chain-details">
                <summary>{t("site.chain.showHashes")}<Icon name="chevronDown" /></summary>
                <ChainHashes t={t} row={row} />
              </details>
            </li>
          );
        })}
      </ol>
      <p className="site-caption">{t("site.chain.note")}</p>
    </div>
  );
}
