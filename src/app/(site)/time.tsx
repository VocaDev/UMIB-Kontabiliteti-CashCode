"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { useI18n } from "@/components/shell/i18n";
import { euros } from "./data";
import { siteT } from "./messages";
import { PRESETS, START, formatHours, yearlySavings } from "./savings";

const FIELDS = [
  { key: "handMinutes", min: 1, max: 10, step: 0.5 },
  { key: "checkMinutes", min: 0.5, max: 5, step: 0.5 },
  { key: "hourCents", min: 300, max: 3000, step: 50 },
] as const;

/** The number runs to its new value, so a preset shows how much changes. */
function useRunning(value: number) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);

  useEffect(() => {
    const start = from.current;
    const began = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const part = Math.min(1, (now - began) / 450);
      from.current = start + (value - start) * (1 - (1 - part) ** 3);
      setShown(from.current);
      if (part < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return shown;
}

// The headline is the result: how many hours this number of bills saves in a year.
export function TimeBack() {
  const t = siteT(useI18n().lang);
  const id = useId();
  const [input, setInput] = useState(START);
  const { minutes, cents } = yearlySavings(input);
  const running = useRunning(minutes);
  const hours = formatHours(minutes);
  const unit = t(hours === "1" ? "site.save.hour" : "site.save.hours");

  function slider(key: keyof typeof input, min: number, max: number, step: number) {
    const shown = key === "hourCents" ? euros(BigInt(input.hourCents)) : String(input[key]).replace(".", ",");
    return (
      <div className="site-slider" key={key}>
        <label htmlFor={`${id}-${key}`}>{t(`site.save.${key}`)}</label>
        <output htmlFor={`${id}-${key}`}>{shown}</output>
        <input id={`${id}-${key}`} type="range" min={min} max={max} step={step} value={input[key]} aria-valuetext={shown}
          style={{ "--fill": `${((input[key] - min) / (max - min)) * 100}%` } as CSSProperties}
          onChange={(event) => setInput((now) => ({ ...now, [key]: Number(event.target.value) }))} />
      </div>
    );
  }

  return (
    <div className="site-time-copy">
      <h2 id="site-save-title">
        <span className="site-sr">{input.bills} {t("site.save.question")} {t("site.save.saves")} {hours} {unit} {t("site.save.year")}</span>
        <span aria-hidden="true">{input.bills} {t("site.save.question")}</span>{" "}
        <span aria-hidden="true">{t("site.save.saves")}</span>
        <span aria-hidden="true" className="site-time-hours" style={{ "--chars": `${hours} ${unit}`.length } as CSSProperties}>{formatHours(running)} {unit}</span>
      </h2>
      <p className="site-time-money" aria-live="polite">{t("site.save.year")}{t("site.save.money")} <b>{euros(cents)}</b></p>
      <p className="site-time-why">{t("site.save.lead")}</p>
      <div className="site-presets" role="group" aria-label={t("site.save.presets")}>
        {(["business", "company", "freelance"] as const).map((key) => (
          <button key={key} type="button" aria-pressed={input.bills === PRESETS[key]}
            onClick={() => setInput((now) => ({ ...now, bills: PRESETS[key] }))}>
            {t(`site.save.preset.${key}`)}
          </button>
        ))}
      </div>
      {slider("bills", 10, 2000, 10)}
      <details className="site-more">
        <summary>{t("site.save.change")}</summary>
        {FIELDS.map(({ key, min, max, step }) => slider(key, min, max, step))}
      </details>
      <p className="site-caption">{t("site.save.note")}</p>
    </div>
  );
}
