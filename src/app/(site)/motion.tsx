"use client";

import { useEffect, useSyncExternalStore } from "react";

export const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
export const WIDE_STORY = "(min-width: 1024px)";
const STORY_QUERY = `${WIDE_STORY} and (prefers-reduced-motion: no-preference)`;

function subscribeToWideStory(onChange: () => void) {
  const query = matchMedia(WIDE_STORY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function useWideStory(): boolean | null {
  return useSyncExternalStore(
    subscribeToWideStory,
    () => matchMedia(WIDE_STORY).matches,
    () => null,
  );
}

function subscribeToStory(onChange: () => void) {
  const query = matchMedia(STORY_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function useStickyStory() {
  return useSyncExternalStore(
    subscribeToStory,
    () => "IntersectionObserver" in window && matchMedia(STORY_QUERY).matches,
    () => false,
  );
}

export function RevealSections() {
  useEffect(() => {
    if (!("IntersectionObserver" in window) || matchMedia(REDUCED_MOTION).matches) return;

    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        target.classList.add("site-revealed");
        observer.unobserve(target);
      }
    });

    const sections = document.querySelectorAll("[data-site-reveal]");
    for (const section of sections) {
      if (section.getBoundingClientRect().top > window.innerHeight) observer.observe(section);
    }
    return () => observer.disconnect();
  }, []);

  return null;
}
