"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useStickyStory, useWideStory, WIDE_STORY } from "./motion";
import { SiteVideo } from "./video";

const steps = [1, 2, 3, 4] as const;

function SealPlaceholder({ label }: { label: string }) {
  // The viewport is unknown during SSR. Reserve space without fetching either video poster.
  return (
    <div className="site-story-seal-placeholder">
      <div className="site-phone">
        <div className="site-story-seal-poster">
          <noscript>
            <picture>
              <source media={WIDE_STORY} srcSet="/site/video/seal-poster.webp" />
              <Image src="/site/video/seal-phone-poster.webp" width={624} height={1216} alt={label} unoptimized />
            </picture>
          </noscript>
        </div>
      </div>
    </div>
  );
}

export function StorySteps({ copy, approvalCaption, journal, summary, sealLabel }: {
  copy: { tag: string; title: string; text: string }[];
  approvalCaption: string;
  journal: ReactNode;
  summary: ReactNode;
  sealLabel: string;
}) {
  const list = useRef<HTMLOListElement>(null);
  const [current, setCurrent] = useState(1);
  const [focused, setFocused] = useState<number | null>(null);
  const wide = useWideStory();
  const sticky = useStickyStory();
  const active = focused ?? current;
  const sealVideo = wide ? "seal" : "seal-phone";

  useEffect(() => {
    const story = list.current;
    if (!sticky || !story) return;
    const targets = story.querySelectorAll<HTMLElement>(".site-story-copy");
    const first = targets[0];
    const last = targets[targets.length - 1];
    let frame = 0;
    let observer: IntersectionObserver;

    const updateProgress = () => {
      frame = 0;
      const start = first.offsetTop + first.offsetHeight / 2;
      const finish = last.offsetTop + last.offsetHeight / 2;
      const position = window.innerHeight / 2 - story.getBoundingClientRect().top;
      const progress = Math.max(0, Math.min(1, (position - start) / (finish - start)));
      story.style.setProperty("--story-progress", String(progress));
    };

    function onScroll() {
      if (!frame) frame = requestAnimationFrame(updateProgress);
    }

    function observe() {
      observer?.disconnect();
      const midpoint = Math.floor(window.innerHeight / 2);
      const bottom = window.innerHeight - midpoint - 1;
      observer = new IntersectionObserver((entries) => {
        const hit = entries.find((entry) => entry.isIntersecting);
        if (hit) setCurrent(Number((hit.target as HTMLElement).dataset.step));
      }, { rootMargin: `-${midpoint}px 0px -${bottom}px 0px` });
      for (const target of targets) observer.observe(target);
      onScroll();
    }
    observe();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", observe);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", observe);
      if (frame) cancelAnimationFrame(frame);
      story.style.removeProperty("--story-progress");
    };
  }, [sticky]);

  return (
    <ol className="site-story-list" ref={list} role="list" data-sticky={sticky} data-active={active}>
      {steps.map((step, index) => {
        const isActive = !sticky || step === active;
        const { tag, title, text } = copy[index];
        return (
          <li key={step} className="site-story-step">
            <div className="site-story-copy" data-step={step}>
              <div>
                <span className="site-step-tag">{tag}{step === 4 && <span className="site-double" aria-hidden="true" />}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </div>
            <div className="site-story-media" data-active={isActive} inert={!isActive}
              onFocus={(event) => {
                if (sticky && (event.target as HTMLElement).matches(":focus-visible")) setFocused(step);
              }}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null);
              }}>
              {step === 1 && (
                <figure className="site-story-approval">
                  <SiteVideo name="approve-phone" active={isActive} />
                  <figcaption className="site-caption">{approvalCaption}</figcaption>
                </figure>
              )}
              {step === 2 && journal}
              {step === 3 && summary}
              {step === 4 && (wide === null
                ? <SealPlaceholder label={sealLabel} />
                : <SiteVideo key={sealVideo} name={sealVideo} active={isActive} />)}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
