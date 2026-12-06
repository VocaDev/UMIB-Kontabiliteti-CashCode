"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/shell/i18n";
import { siteT } from "./messages";
import { REDUCED_MOTION } from "./motion";
import { SiteIcon } from "./ui-icon";

const recordings = {
  seal: { width: 1392, height: 960, label: "site.video.seal" },
  "approve-phone": { width: 624, height: 1216, label: "site.video.approve" },
  "expense-phone": { width: 624, height: 1216, label: "site.video.expense" },
  "seal-phone": { width: 624, height: 1216, label: "site.video.seal" },
} as const;

export function SiteVideo({ name, active = true }: {
  name: keyof typeof recordings;
  active?: boolean;
}) {
  const t = siteT(useI18n().lang);
  const ref = useRef<HTMLVideoElement>(null);
  const visible = useRef(false);
  const preference = useRef<"play" | "pause" | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const { width, height, label } = recordings[name];
  const source = `/site/video/${name}`;
  const poster = `${source}-poster.webp`;
  const phone = name.endsWith("-phone");

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (!active) {
      video.pause();
      return;
    }

    const motion = matchMedia(REDUCED_MOTION);
    function update() {
      if (!video) return;
      if (motion.matches && !visible.current && !video.paused) preference.current = null;
      const shouldPlay = preference.current === "play" ||
        (preference.current === null && !motion.matches);
      if (visible.current && shouldPlay && !document.hidden) {
        void video.play().catch(() => {});
      } else {
        video.pause();
      }
    }

    const observer = "IntersectionObserver" in window ? new IntersectionObserver(([entry]) => {
      visible.current = entry.isIntersecting && entry.intersectionRatio >= 0.4;
      update();
    }, { threshold: 0.4 }) : null;
    observer?.observe(video);
    motion.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);

    return () => {
      observer?.disconnect();
      motion.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
      visible.current = false;
      video.pause();
    };
  }, [active, failed]);

  function togglePlayback() {
    const video = ref.current;
    if (!video) return;
    if (video.paused) {
      preference.current = "play";
      if (visible.current || !("IntersectionObserver" in window)) {
        void video.play().catch(() => {});
      } else {
        video.scrollIntoView({ block: "center", behavior: "instant" });
      }
    } else {
      preference.current = "pause";
      video.pause();
    }
  }

  return (
    <div className={phone ? "site-video site-video-phone" : "site-video"}>
      <div className={phone ? "site-phone site-video-screen" : "site-video-screen"}>
        {failed ? (
          <Image src={poster} width={width} height={height} alt={t(label)} unoptimized />
        ) : (
          <video
            ref={ref}
            muted
            loop
            playsInline
            preload="none"
            poster={poster}
            width={width}
            height={height}
            aria-label={t(label)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={(event) => {
              if (event.target === event.currentTarget) setFailed(true);
            }}
          >
            <source src={`${source}.webm`} type="video/webm" />
            <source src={`${source}.mp4`} type="video/mp4" onError={() => setFailed(true)} />
          </video>
        )}
      </div>
      {!failed && (
        <button type="button" className="site-icon-button" onClick={togglePlayback}
          aria-label={t(playing ? "site.video.pause" : "site.video.play")}>
          <SiteIcon name={playing ? "pause" : "play"} />
        </button>
      )}
    </div>
  );
}
