"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { messages, type Lang, type Messages } from "@/messages";

// Sign-up and sign-in pages belong to the auth issue (Genti).
// If his pages use other paths, change only these two lines.
const SIGN_UP_PATH = "/regjistrohu";
const SIGN_IN_PATH = "/kycu";

const LANG_KEY = "kontix-lang";
const THEME_KEY = "kontix-theme";
type Theme = "light" | "dark";

function usePrefs() {
  // Albanian and light are the defaults; saved choices load after the first render.
  const [lang, setLangState] = useState<Lang>("sq");
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    try {
      if (localStorage.getItem(LANG_KEY) === "en") {
        setLangState("en");
        document.documentElement.lang = "en";
      }
      if (localStorage.getItem(THEME_KEY) === "dark") {
        document.documentElement.setAttribute("data-theme", "dark");
        setTheme("dark");
      }
    } catch {
      /* storage blocked */
    }
  }, []);

  function setLang(next: Lang) {
    setLangState(next);
    document.documentElement.lang = next;
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      /* storage blocked */
    }
  }

  function toggleTheme() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    if (next === "dark") document.documentElement.setAttribute("data-theme", "dark");
    else document.documentElement.removeAttribute("data-theme");
    setTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* storage blocked */
    }
  }

  return { lang, setLang, theme, toggleTheme, t: messages[lang] };
}

function SunIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

function ModeButtons({ t }: { t: Messages }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Link
        href={`${SIGN_UP_PATH}?mode=accountant`}
        className="rounded-xl bg-primary px-5 py-4 text-primary-ink transition-opacity hover:opacity-90"
      >
        <span className="block text-base font-semibold">{t.modes.accountant}</span>
        <span className="mt-0.5 block text-sm opacity-80">{t.modes.accountantHint}</span>
      </Link>
      <Link
        href={`${SIGN_UP_PATH}?mode=business`}
        className="rounded-xl border border-rule-2 bg-bg px-5 py-4 text-ink transition-colors hover:bg-hover"
      >
        <span className="block text-base font-semibold">{t.modes.business}</span>
        <span className="mt-0.5 block text-sm text-ink-2">{t.modes.businessHint}</span>
      </Link>
    </div>
  );
}

export function SiteHome() {
  const { lang, setLang, theme, toggleTheme, t } = usePrefs();
  const h = t.home;
  const langs: Lang[] = ["sq", "en"];
  const themeLabel = theme === "dark" ? t.common.themeToLight : t.common.themeToDark;

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden">
      <header className="border-b border-rule">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/" className="flex shrink-0 items-center gap-2 rounded-lg" aria-label="Kontix">
            <Image
              src={theme === "dark" ? "/kontix-logo-dark.png" : "/kontix-logo.png"}
              alt=""
              width={28}
              height={28}
              priority
            />
            <span className="text-[17px] font-semibold tracking-tight text-ink">Kontix</span>
          </Link>
          <div className="flex items-center gap-1.5 sm:gap-3">
            <div role="group" aria-label={t.common.language} className="flex rounded-lg bg-soft p-0.5">
              {langs.map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setLang(l)}
                  aria-pressed={lang === l}
                  className={`h-8 min-w-9 rounded-md px-2 text-xs font-medium uppercase transition-colors ${
                    lang === l ? "bg-bg text-ink shadow-sm" : "text-ink-3 hover:text-ink"
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={themeLabel}
              title={themeLabel}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-2 transition-colors hover:bg-hover hover:text-ink"
            >
              {theme === "dark" ? <SunIcon /> : <MoonIcon />}
            </button>
            <Link
              href={SIGN_IN_PATH}
              className="rounded-lg px-2.5 py-2 text-sm font-medium text-link transition-colors hover:bg-hover"
            >
              {t.common.signIn}
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto max-w-5xl px-4 pb-14 pt-12 sm:px-6 sm:pb-20 sm:pt-20">
          <p className="text-sm font-medium text-gold-ink">{h.eyebrow}</p>
          <h1 className="mt-3 max-w-3xl text-[34px] font-semibold leading-[1.1] tracking-tight text-ink sm:text-5xl">
            {h.title}
          </h1>
          <p className="mt-5 max-w-2xl text-base text-ink-2 sm:text-lg">{h.lead}</p>
          <div className="mt-9 max-w-2xl">
            <p className="mb-3 text-sm font-medium text-ink">{h.choose}</p>
            <ModeButtons t={t} />
            <p className="mt-4 text-sm text-ink-2">
              {h.haveAccount}{" "}
              <Link href={SIGN_IN_PATH} className="font-medium text-link underline-offset-4 hover:underline">
                {t.common.signIn}
              </Link>
            </p>
          </div>
        </section>

        {/* Who it is for */}
        <section className="border-t border-rule bg-side">
          <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-20">
            <h2 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{h.whoTitle}</h2>
            <p className="mt-2 max-w-2xl text-ink-2">{h.whoLead}</p>
            <div className="mt-8 grid gap-4 md:grid-cols-2">
              {[
                { title: h.accountantTitle, text: h.accountantText, points: h.accountantPoints, label: t.modes.accountant },
                { title: h.businessTitle, text: h.businessText, points: h.businessPoints, label: t.modes.business },
              ].map((c) => (
                <div key={c.title} className="rounded-xl border border-rule bg-bg p-5 sm:p-6">
                  <p className="text-xs font-medium uppercase tracking-wide text-ink-3">{c.label}</p>
                  <h3 className="mt-1.5 text-lg font-semibold text-ink">{c.title}</h3>
                  <p className="mt-2 text-sm text-ink-2">{c.text}</p>
                  <ul className="mt-4 divide-y divide-rule border-t border-rule">
                    {c.points.map((p) => (
                      <li key={p} className="py-2.5 text-sm text-ink">
                        {p}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* What the AI does */}
        <section className="border-t border-rule">
          <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-20">
            <h2 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{h.aiTitle}</h2>
            <p className="mt-2 max-w-2xl text-ink-2">{h.aiLead}</p>
            <dl className="mt-8 grid gap-x-10 border-t border-rule sm:grid-cols-2">
              {h.aiItems.map((item) => (
                <div key={item.title} className="border-b border-rule py-5">
                  <dt className="font-semibold text-ink">{item.title}</dt>
                  <dd className="mt-1 text-sm text-ink-2">{item.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* How it works */}
        <section className="border-t border-rule bg-side">
          <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-20">
            <h2 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{h.howTitle}</h2>
            <ol className="mt-8 grid gap-4 md:grid-cols-3">
              {h.howSteps.map((step, i) => (
                <li key={step.title} className="rounded-xl border border-rule bg-bg p-5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-soft text-sm font-semibold text-ink">
                    {i + 1}
                  </span>
                  <h3 className="mt-4 font-semibold text-ink">{step.title}</h3>
                  <p className="mt-1 text-sm text-ink-2">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Closing call to action */}
        <section className="border-t border-rule">
          <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-16">
            <h2 className="text-2xl font-semibold tracking-tight text-ink">{h.ctaTitle}</h2>
            <div className="mt-6 max-w-2xl">
              <ModeButtons t={t} />
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-rule">
        <div className="mx-auto max-w-5xl px-4 py-6 text-xs text-ink-3 sm:px-6">© 2026 {t.common.footer}</div>
      </footer>
    </div>
  );
}
