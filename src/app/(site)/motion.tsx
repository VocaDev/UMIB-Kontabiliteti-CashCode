"use client";

import { useEffect } from "react";

// Starts the animation of a [data-play] block once, when it comes into view. Until then the block waits
// in its first state, so the class "site-motion" is set here: without JavaScript everything is final.
// With reduced motion the CSS keeps only the fades and drops every movement.
export function PlayWhenSeen() {
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const blocks = [...document.querySelectorAll("[data-play]")];
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        target.classList.add("site-seen");
        observer.unobserve(target);
      }
    }, { rootMargin: "0px 0px -22% 0px" });
    for (const block of blocks) {
      // What the visitor already sees stays as it is: hiding it now would flash.
      if (block.getBoundingClientRect().top < window.innerHeight * 0.78) block.classList.add("site-seen");
      else observer.observe(block);
    }
    document.querySelector(".kontix-site")?.classList.add("site-motion");
    return () => observer.disconnect();
  }, []);

  return null;
}
