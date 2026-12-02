// Una diapositiva dibuixada: la mateixa per a la miniatura, la vista d'edició, el mode presentació i el PDF.
// Es dibuixa a mida lògica (1.280 × 720 o 960 × 720) i s'escala amb `transform`.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { FONTS } from "../lib/page";
import { fontStack } from "../lib/fonts";
import { inkFor, layoutOf, slideSize, themeOf, type DeckCfg, type Region, type Slide } from "../lib/slides";
import { mdToHtml } from "../editor/slideKit";
import { resolveAsset } from "../editor/media";

export function slideVars(cfg: DeckCfg, s: Slide): CSSProperties {
  const t = themeOf(cfg.theme);
  const { W, H } = slideSize(cfg.ratio);
  const ink = inkFor(t, s.bg);
  return {
    width: W,
    height: H,
    "--s-bg": s.bg || t.bg,
    "--s-fg": ink.fg,
    "--s-accent": t.accent,
    "--s-muted": ink.muted,
    "--s-head": t.head ? fontStack(t.head) : FONTS.Literata,
    "--s-body": t.body ? fontStack(t.body) : FONTS.Inter,
  } as CSSProperties;
}

export const regionStyle = (r: Region): CSSProperties =>
  ({ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%`, "--size": `${r.size}px`, textAlign: r.align }) as CSSProperties;

/** Redueix la lletra d'una zona fins que el text hi cap (com «Ajusta el text» de PowerPoint). */
export function fitRegion(el: HTMLElement) {
  let f = 1;
  el.style.setProperty("--fit", "1");
  for (let i = 0; i < 12 && el.scrollHeight > el.clientHeight + 6 && f > 0.4; i++) {
    f -= 0.06;
    el.style.setProperty("--fit", f.toFixed(2));
  }
}

/** Posa les dades a les imatges que encara no s'havien llegit. */
function useImages(ref: React.RefObject<HTMLElement | null>, dep: unknown) {
  const [, bump] = useState(0);
  useEffect(() => {
    const imgs = [...(ref.current?.querySelectorAll<HTMLImageElement>("img[data-src]:not([src])") ?? [])];
    let alive = true;
    for (const img of imgs) {
      const src = (img.dataset.src || "").replace(/&amp;/g, "&");
      resolveAsset(src)
        .then(() => alive && bump((n) => n + 1))
        .catch(() => img.classList.add("missing"));
    }
    return () => {
      alive = false;
    };
  }, [ref, dep]);
}

function Html({ md, className, style }: { md: string; className: string; style: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const html = mdToHtml(md);
  useLayoutEffect(() => {
    if (ref.current) fitRegion(ref.current);
  });
  useImages(ref, html);
  return <div ref={ref} className={className} style={style} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function SlideView({ slide, cfg, scale = 1, children }: { slide: Slide; cfg: DeckCfg; scale?: number; children?: ReactNode }) {
  const L = layoutOf(slide.layout);
  const { W, H } = slideSize(cfg.ratio);
  return (
    <div className="slide-scale" style={{ width: W * scale, height: H * scale }}>
      <div className={`slide l-${slide.layout}`} style={{ ...slideVars(cfg, slide), transform: `scale(${scale})` }}>
        {L.title && slide.title.trim() && <Html md={slide.title} className={`sr sr-title v-${L.title.valign}`} style={regionStyle(L.title)} />}
        {L.body && slide.body.trim() && <Html md={slide.body} className={`sr sr-body v-${L.body.valign}`} style={regionStyle(L.body)} />}
        {L.body2 && slide.body2.trim() && <Html md={slide.body2} className={`sr sr-body v-${L.body2.valign}`} style={regionStyle(L.body2)} />}
        {slide.boxes.map((b) => (
          <Html key={b.id} md={b.md} className="sr sbox-v" style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%`, "--size": "24px" } as CSSProperties} />
        ))}
        {children}
      </div>
    </div>
  );
}
