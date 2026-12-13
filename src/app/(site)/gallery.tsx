"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useI18n } from "@/components/shell/i18n";
import { gallery, type GalleryScreenshot } from "./data";
import { siteT } from "./messages";
import { REDUCED_MOTION } from "./motion";
import { ProductImage } from "./product-image";
import { SiteIcon } from "./ui-icon";

function galleryAlt(t: ReturnType<typeof siteT>, screenshot: GalleryScreenshot) {
  return t(screenshot === "phone-ai" ? "site.image.phone-ai.alt" : `site.image.${screenshot}`);
}

export function SiteGallery() {
  const t = siteT(useI18n().lang);
  const scroller = useRef<HTMLDivElement>(null);
  const items = useRef<HTMLUListElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLAnchorElement>(null);
  const [selected, setSelected] = useState<GalleryScreenshot | null>(null);
  const [edges, setEdges] = useState({ previous: false, next: true });

  useEffect(() => {
    const track = scroller.current;
    if (!track) return;

    const measure = () => {
      const previous = track.scrollLeft > 2;
      const next = track.scrollLeft < track.scrollWidth - track.clientWidth - 2;
      setEdges((current) => current.previous === previous && current.next === next ? current : { previous, next });
    };

    track.addEventListener("scroll", measure, { passive: true });
    const resize = new ResizeObserver(measure);
    resize.observe(track);
    return () => {
      resize.disconnect();
      track.removeEventListener("scroll", measure);
    };
  }, []);

  function move(direction: "previous" | "next") {
    const track = scroller.current;
    const list = items.current;
    if (!track || !list || !edges[direction]) return;
    const positions = Array.from(list.children, (item) => (item as HTMLElement).offsetLeft);
    const offsets = positions.map((position) => position - positions[0]);
    const next = direction === "next"
      ? offsets.find((offset) => offset > track.scrollLeft + 2)
      : offsets.findLast((offset) => offset < track.scrollLeft - 2);

    track.scrollTo({
      left: next ?? (direction === "next" ? track.scrollWidth : 0),
      behavior: matchMedia(REDUCED_MOTION).matches ? "instant" : "smooth",
    });
  }

  function scrollByKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    move(event.key === "ArrowLeft" ? "previous" : "next");
  }

  function enlarge(event: MouseEvent<HTMLAnchorElement>, screenshot: GalleryScreenshot) {
    if (!dialog.current?.showModal || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
    event.preventDefault();
    opener.current = event.currentTarget;
    setSelected(screenshot);
    dialog.current.showModal();
  }

  return (
    <>
      <div className="site-wrap site-gallery-heading">
        <h2 id="site-gallery-title">{t("site.gallery.title")}</h2>
        <div className="site-gallery-controls">
          <button type="button" className="site-icon-button" aria-label={t("site.gallery.previous")}
            aria-controls="site-gallery-track" aria-disabled={!edges.previous}
            onClick={() => move("previous")}><SiteIcon name="previous" /></button>
          <button type="button" className="site-icon-button" aria-label={t("site.gallery.next")}
            aria-controls="site-gallery-track" aria-disabled={!edges.next}
            onClick={() => move("next")}><SiteIcon name="next" /></button>
        </div>
      </div>
      <div className="site-wrap">
        <div className="site-gallery-track" id="site-gallery-track" ref={scroller} tabIndex={0}
          role="region" aria-label={t("site.gallery.region")} onKeyDown={scrollByKey}>
          <ul className="site-gallery-items" role="list" ref={items}>
            {gallery.map((screenshot) => {
              const phone = screenshot.startsWith("phone-");
              const caption = t(`site.image.${screenshot}`);
              const sizes = phone
                ? "(min-width: 1264px) 166px, (min-width: 704px) 13.2vw, 93px"
                : "(min-width: 1264px) 576px, (min-width: 704px) 45.6vw, 320px";

              return (
                <li key={screenshot} className={phone ? "site-gallery-phone" : "site-gallery-desk"}>
                  <figure>
                    <a href={`/site/img/${screenshot}.webp`}
                      aria-label={`${t("site.gallery.enlarge")} · ${caption}`}
                      onClick={(event) => enlarge(event, screenshot)}>
                      <ProductImage name={screenshot} alt={galleryAlt(t, screenshot)} sizes={sizes} />
                    </a>
                    <figcaption>{caption}</figcaption>
                  </figure>
                </li>
              );
            })}
          </ul>
        </div>
        <p className="site-caption site-gallery-note">{t("site.gallery.note")}</p>
      </div>
      <dialog className="site-gallery-dialog" ref={dialog} aria-labelledby="site-gallery-dialog-title"
        onClose={() => { setSelected(null); opener.current?.focus(); }}>
        <div className="site-dialog-bar">
          <span id="site-gallery-dialog-title">{selected ? t(`site.image.${selected}`) : t("site.gallery.region")}</span>
          <button className="site-icon-button" type="button" aria-label={t("site.gallery.close")}
            onClick={() => dialog.current?.close()}><SiteIcon name="close" /></button>
        </div>
        {selected && (
          <ProductImage name={selected} alt={galleryAlt(t, selected)}
            sizes={selected.startsWith("phone-") ? "(max-width: 400px) 90vw, 42vh" : "(max-width: 1200px) 94vw, 1120px"} />
        )}
      </dialog>
    </>
  );
}
