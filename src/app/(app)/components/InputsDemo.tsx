"use client";

// The input components of #78 on the showcase page, in Albanian and English.
// Sample texts live here because this is a developer page, not a product screen.

import { useState, type ReactNode } from "react";
import {
  DateField,
  MoneyField,
  PhotoUpload,
  formatDate,
  isPostingAllowed,
  type DateFieldMessages,
  type MoneyFieldLabels,
  type PhotoUploadLabels,
  type PostingDateCheck,
} from "../../../components/ui";

type Lang = "sq" | "en";

const MONTHS: Record<Lang, string[]> = {
  sq: ["janar", "shkurt", "mars", "prill", "maj", "qershor", "korrik", "gusht", "shtator", "tetor", "nëntor", "dhjetor"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};
const monthName = (lang: Lang, ym: string) => MONTHS[lang][Number(ym.slice(5, 7)) - 1];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// A fixed date, so the six cases always show the same way.
const TODAY = "2026-11-15";
const OPEN = ["2026-10", "2026-11"];
const SEALED = [{ month: "2026-09", sealedBy: "Genti Voca" }];

const MONEY: Record<Lang, MoneyFieldLabels & { label: string; hint: string }> = {
  sq: {
    label: "Shuma",
    hint: "Provo 1.234 ose 1 234,56",
    invalid: "Kjo nuk është shumë. Shkruaj p.sh. 1 234,56",
    question: (a) => `Keni menduar ${a}?`,
    yes: "Po",
    no: "Jo",
  },
  en: {
    label: "Amount",
    hint: "Try 1.234 or 1 234,56",
    invalid: "This isn't an amount. Type e.g. 1 234,56",
    question: (a) => `Did you mean ${a}?`,
    yes: "Yes",
    no: "No",
  },
};

const UPLOAD: Record<Lang, PhotoUploadLabels> = {
  sq: {
    title: "Fotografo faturën",
    hint: "JPEG, PNG, WebP ose PDF, deri në 10 MB",
    takePhoto: "Hap kamerën",
    chooseFile: "Zgjidh skedarin",
    dropHere: "ose tërhiqe skedarin këtu",
    remove: "Hiqe",
    errors: {
      type: "Ky lloj skedari nuk pranohet. Përdor JPEG, PNG, WebP ose PDF.",
      size: "Skedari është më i madh se 10 MB.",
      empty: "Skedari është bosh.",
    },
  },
  en: {
    title: "Photograph the invoice",
    hint: "JPEG, PNG, WebP or PDF, up to 10 MB",
    takePhoto: "Open the camera",
    chooseFile: "Choose a file",
    dropHere: "or drag the file here",
    remove: "Remove",
    errors: {
      type: "This file type isn't accepted. Use JPEG, PNG, WebP or PDF.",
      size: "The file is larger than 10 MB.",
      empty: "The file is empty.",
    },
  },
};

type Mode = "books" | "plain";

function dateMessages(lang: Lang, mode: Mode): DateFieldMessages {
  const m = (ym: string) => monthName(lang, ym);
  const nextOpen = (day: string | null) => (day ? m(day.slice(0, 7)) : "");
  if (lang === "sq") {
    return mode === "plain"
      ? {
          previous: (c) => `Kjo shkon në ${m(c.month)}, jo në këtë muaj. Ndryshon TVSH-ja e muajit ${m(c.month)}.`,
          future: (c) => `Kjo datë është në ${m(c.month)}, muajin që vjen.`,
          sealed: (c) => `${cap(m(c.month))} është mbyllur. Ky shpenzim do të regjistrohet në ${nextOpen(c.firstOpenDay)}.`,
          wrongYear: (c) => `Keni menduar ${formatDate(c.suggestion)}?`,
          outOfRange: () => "Kjo datë është shumë larg. Zgjidh një ditë të këtij muaji ose të muajit të kaluar.",
          invalid: "Kjo nuk është datë. Shkruaj p.sh. 20.10.2026",
          useDate: (d) => `Përdor ${d}`,
        }
      : {
          previous: (c) => `Periudha ${m(c.month)} është ende e hapur. Regjistrimi ndryshon deklaratën e TVSH-së për ${m(c.month)}.`,
          future: (c) => `Regjistrimi shkon në periudhën e ardhshme (${m(c.month)}).`,
          sealed: (c) => `Periudha ${m(c.month)} është vulosur nga ${c.sealedBy}. Për korrigjim, bëni storno në një periudhë të hapur.`,
          wrongYear: (c) => `Viti duket gabim. Keni menduar ${formatDate(c.suggestion)}?`,
          outOfRange: () => "Data është jashtë periudhave të hapura.",
          invalid: "Data nuk është e vlefshme. Formati: dd.mm.vvvv",
          useDate: (d) => `Përdor ${d}`,
        };
  }
  return mode === "plain"
    ? {
        previous: (c) => `This goes into ${m(c.month)}, not this month. ${m(c.month)}'s VAT changes.`,
        future: (c) => `This date is in ${m(c.month)}, next month.`,
        sealed: (c) => `${m(c.month)} is closed. This expense will be booked in ${nextOpen(c.firstOpenDay)}.`,
        wrongYear: (c) => `Did you mean ${formatDate(c.suggestion)}?`,
        outOfRange: () => "This date is too far away. Pick a day in this month or last month.",
        invalid: "This isn't a date. Type e.g. 20.10.2026",
        useDate: (d) => `Use ${d}`,
      }
    : {
        previous: (c) => `The ${m(c.month)} period is still open. This entry changes the ${m(c.month)} VAT return.`,
        future: (c) => `The entry goes into the next period (${m(c.month)}).`,
        sealed: (c) => `The ${m(c.month)} period was sealed by ${c.sealedBy}. To correct it, post a reversal in an open period.`,
        wrongYear: (c) => `The year looks wrong. Did you mean ${formatDate(c.suggestion)}?`,
        outOfRange: () => "The date is outside the open periods.",
        invalid: "The date isn't valid. Format: dd.mm.yyyy",
        useDate: (d) => `Use ${d}`,
      };
}

const CASES = ["12.11.2026", "20.10.2026", "30.09.2026", "20.10.2025", "01.12.2026", "10.02.2026"];

export function InputsDemo({ section }: { section: (title: string, children: ReactNode) => ReactNode }) {
  const [lang, setLang] = useState<Lang>("sq");
  const [mode, setMode] = useState<Mode>("plain");
  const [amount, setAmount] = useState<string | null>(null);
  const [file, setFile] = useState<string>("none");
  const [check, setCheck] = useState<PostingDateCheck | null>(null);

  const toggles = (
    <div className="flex flex-wrap gap-2 text-sm">
      {(["sq", "en"] as const).map((l) => (
        <button key={l} type="button" onClick={() => setLang(l)} aria-pressed={lang === l} className={`rounded-(--r) px-2.5 py-1 ${lang === l ? "bg-sel font-medium" : "text-ink-2 hover:bg-hover"}`}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );

  return (
    <>
      {section(
        "Money field",
        <div className="flex flex-col gap-3">
          {toggles}
          <div className="max-w-xs">
            <MoneyField key={lang} label={MONEY[lang].label} hint={MONEY[lang].hint} labels={MONEY[lang]} value={amount} onChange={setAmount} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-xs text-ink-3">Value sent to the server: {amount ?? "null"}</p>
            <button type="button" onClick={() => setAmount(null)} className="rounded-(--r) px-2.5 py-1 text-sm text-ink-2 hover:bg-hover">
              Reset to null
            </button>
          </div>
        </div>,
      )}

      {section(
        "Photo upload",
        <div className="flex flex-col gap-3">
          {toggles}
          <div className="max-w-md">
            <PhotoUpload labels={UPLOAD[lang]} onFile={(f) => setFile(f ? f.name : "none")} />
          </div>
          <p className="text-xs text-ink-3">File passed on: {file}</p>
        </div>,
      )}

      {section(
        "Date field with the posting date guard (today 15.11.2026, October open, September sealed)",
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-4">
            {toggles}
            <div className="flex gap-2 text-sm">
              {(["plain", "books"] as const).map((m) => (
                <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} className={`rounded-(--r) px-2.5 py-1 ${mode === m ? "bg-sel font-medium" : "text-ink-2 hover:bg-hover"}`}>
                  {m === "plain" ? "Own business" : "Accountant"}
                </button>
              ))}
            </div>
          </div>
          <div className="max-w-md">
            <DateField
              key={`${lang}-${mode}`}
              label={lang === "sq" ? "Data" : "Date"}
              placeholder={lang === "sq" ? "dd.mm.vvvv" : "dd.mm.yyyy"}
              messages={dateMessages(lang, mode)}
              today={TODAY}
              openMonths={OPEN}
              sealedMonths={SEALED}
              onCheck={setCheck}
            />
          </div>
          <p className="text-xs text-ink-3">
            Check: {check ? `${check.kind}, posting ${isPostingAllowed(check) ? "allowed" : "blocked"}` : "none"}. The six cases: {CASES.join(", ")}
          </p>
        </div>,
      )}
    </>
  );
}
