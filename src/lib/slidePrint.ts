// PDF d'una presentació: una diapositiva per full, a la mida de la diapositiva, amb el diàleg d'impressió.
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { SlideView } from "../components/SlideView";
import { resolveAsset } from "../editor/media";
import { imagesOf } from "../editor/slideKit";
import { api } from "./api";
import { injectPageCss } from "./pageCss";
import { slideSize, type DeckCfg, type Slide } from "./slides";

const frames = (n: number) => new Promise<void>((r) => {
  const step = (k: number) => (k <= 0 ? r() : requestAnimationFrame(() => step(k - 1)));
  step(n);
});

/** Llegeix totes les imatges abans de dibuixar, perquè surtin al primer cop. */
export async function preloadImages(slides: Slide[]) {
  const srcs = new Set(slides.flatMap((s) => [s.title, s.body, s.body2, ...s.boxes.map((b) => b.md)].flatMap(imagesOf)));
  await Promise.all([...srcs].map((s) => resolveAsset(s).catch(() => "")));
}

export async function printSlides(slides: Slide[], cfg: DeckCfg) {
  injectPageCss();
  await preloadImages(slides);
  await document.fonts?.ready;
  document.querySelectorAll("body > .print-root").forEach((n) => n.remove());
  const root = document.createElement("div");
  root.className = "print-root slides-print";
  document.body.appendChild(root);
  const { W, H } = slideSize(cfg.ratio);
  const r = createRoot(root);
  flushSync(() => r.render(slides.map((s) => createElement("div", { key: s.id, className: "pg", style: { width: W, height: H, position: "relative", overflow: "hidden" } }, createElement(SlideView, { slide: s, cfg })))));
  document.querySelectorAll("style[data-slide-page]").forEach((n) => n.remove());
  const style = document.createElement("style");
  style.dataset.slidePage = "";
  document.head.appendChild(style);
  style.textContent = `@page { size: ${W}px ${H}px; margin: 0; }`;
  await frames(3);
  if (/Mac/i.test(navigator.userAgent)) await api.printPage();
  else window.print();
}
