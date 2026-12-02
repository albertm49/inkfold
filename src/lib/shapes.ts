// Formes per a portades i dissenys (com a Canva o Word): rectangles, cercles, triangles, línies…
// Són elements lliures del full (`::: free … shape=rect`), amb farciment, contorn i, si es vol, text a dins.
// Les mides van en mil·límetres; el dibuix és un SVG amb el mateix sistema de coordenades.
import { inkOn, normHex } from "./page";
import { t } from "../i18n";

export const SHAPES = ["rect", "round", "ellipse", "tri", "rtri", "diamond", "star", "wave", "arrow", "line"] as const;
export type ShapeKind = (typeof SHAPES)[number];

export const isShape = (v: unknown): v is ShapeKind => SHAPES.includes(v as ShapeKind);

export const shapeLabel = (k: ShapeKind) =>
  ({
    rect: t("Rectangle"),
    round: t("Rectangle arrodonit"),
    ellipse: t("Cercle o el·lipse"),
    tri: t("Triangle"),
    rtri: t("Triangle rectangle"),
    diamond: t("Rombe"),
    star: t("Estrella"),
    wave: t("Ona"),
    arrow: t("Fletxa"),
    line: t("Línia"),
  })[k];

/** Mida inicial (mm) de cada forma en inserir-la. */
export const SHAPE_SIZE: Record<ShapeKind, { w: number; h: number }> = {
  rect: { w: 80, h: 50 },
  round: { w: 80, h: 50 },
  ellipse: { w: 60, h: 60 },
  tri: { w: 60, h: 52 },
  rtri: { w: 80, h: 60 },
  diamond: { w: 60, h: 60 },
  star: { w: 60, h: 57 },
  wave: { w: 120, h: 40 },
  arrow: { w: 80, h: 40 },
  line: { w: 90, h: 4 },
};

export const SHAPE_COLORS = ["#3f6656", "#b5132f", "#d9774b", "#e8b84a", "#2f5d8a", "#2c2721", "#f6f0e4", "#ffffff"];

export type ShapeStyle = { shape: ShapeKind; w: number; h: number; fill?: string; stroke?: string; sw?: number };

const f = (n: number) => Math.round(n * 100) / 100;

/** El contorn de la forma, en coordenades de mm dins d'una capsa w × h. */
export function shapeGeometry(k: ShapeKind, w: number, h: number): string {
  switch (k) {
    case "rect":
      return `<rect x="0" y="0" width="${f(w)}" height="${f(h)}"/>`;
    case "round": {
      const r = f(Math.min(w, h) * 0.18);
      return `<rect x="0" y="0" width="${f(w)}" height="${f(h)}" rx="${r}" ry="${r}"/>`;
    }
    case "ellipse":
      return `<ellipse cx="${f(w / 2)}" cy="${f(h / 2)}" rx="${f(w / 2)}" ry="${f(h / 2)}"/>`;
    case "tri":
      return `<path d="M${f(w / 2)} 0L${f(w)} ${f(h)}H0Z"/>`;
    case "rtri":
      return `<path d="M0 0L${f(w)} ${f(h)}H0Z"/>`;
    case "diamond":
      return `<path d="M${f(w / 2)} 0L${f(w)} ${f(h / 2)}L${f(w / 2)} ${f(h)}L0 ${f(h / 2)}Z"/>`;
    case "star": {
      const pts: string[] = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 0.4 : 1;
        pts.push(`${f(w / 2 + (w / 2) * r * Math.cos(a))} ${f(h * 0.525 + h * 0.525 * r * Math.sin(a))}`);
      }
      return `<path d="M${pts.join("L")}Z"/>`;
    }
    case "wave":
      return `<path d="M0 ${f(h * 0.3)}C${f(w * 0.25)} ${f(-h * 0.1)} ${f(w * 0.5)} ${f(h * 0.7)} ${f(w * 0.75)} ${f(h * 0.3)}S${f(w)} ${f(h * 0.1)} ${f(w)} ${f(h * 0.2)}V${f(h)}H0Z"/>`;
    case "arrow": {
      const hw = Math.min(w * 0.45, h * 0.9);
      return `<path d="M0 ${f(h * 0.3)}H${f(w - hw)}V0L${f(w)} ${f(h / 2)}L${f(w - hw)} ${f(h)}V${f(h * 0.7)}H0Z"/>`;
    }
    case "line":
      return `<path d="M0 ${f(h / 2)}H${f(w)}"/>`;
  }
}

/** Colors efectius: una línia no té farciment i el seu color és el del contorn. */
export function shapePaint(s: Pick<ShapeStyle, "shape" | "fill" | "stroke" | "sw">) {
  const fill = s.fill === "none" ? "none" : normHex(s.fill) ?? "#3f6656";
  const stroke = s.stroke === "none" || !s.stroke ? "none" : normHex(s.stroke) ?? "none";
  if (s.shape === "line") return { fill: "none", stroke: stroke === "none" ? (fill === "none" ? "#2c2721" : fill) : stroke, sw: s.sw || 0.8 };
  return { fill, stroke, sw: stroke === "none" ? 0 : s.sw || 0.6 };
}

/** L'SVG de la forma (sense text). `px`: mida de la capsa en px, si es vol amb mida fixa. */
export function shapeSvg(s: ShapeStyle, px?: { w: number; h: number }): string {
  const p = shapePaint(s);
  const size = px ? ` width="${f(px.w)}" height="${f(px.h)}"` : ` width="100%" height="100%"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(s.w)} ${f(s.h)}"${size} preserveAspectRatio="none" overflow="visible" style="overflow:visible;display:block"><g fill="${p.fill}" stroke="${p.stroke}" stroke-width="${f(p.sw)}" stroke-linejoin="round" stroke-linecap="round">${shapeGeometry(s.shape, s.w, s.h)}</g></svg>`;
}

/** Color del text de dins de la forma: el triat o, si no, el que es llegeix millor sobre el farciment. */
export function shapeInk(s: { fill?: string; ink?: string }): string {
  return normHex(s.ink) ?? inkOn(s.fill === "none" ? "#ffffff" : normHex(s.fill) ?? "#3f6656");
}

/** Icona petita de cada forma per als menús (24 × 24). */
export function shapeIcon(k: ShapeKind): string {
  const box: Record<ShapeKind, [number, number]> = { rect: [18, 13], round: [18, 13], ellipse: [16, 16], tri: [18, 15], rtri: [17, 15], diamond: [16, 16], star: [18, 17], wave: [20, 12], arrow: [19, 12], line: [18, 2] };
  const [w, h] = box[k];
  const g = shapeGeometry(k, w, h);
  return `<g transform="translate(${f((24 - w) / 2)} ${f((24 - h) / 2)})" ${k === "line" ? 'fill="none" stroke="currentColor" stroke-width="2"' : 'fill="currentColor" stroke="none"'}>${g}</g>`;
}

/** Dibuixa la forma (i el text) en un PNG, per a l'exportació a Word. */
/** Alineació del text de dins: a l'esquerra, centrat (per defecte) o a la dreta. */
/** Un quadre de text (sense farciment ni contorn) comença a dalt, com a Word; una forma té el text al mig. */
export const isTextBox = (s: { fill?: string; stroke?: string }) => s.fill === "none" && (!s.stroke || s.stroke === "none");

export const textAlignOf = (ta?: string) => (ta === "l" ? "left" : ta === "r" ? "right" : "center");

export async function shapePng(s: ShapeStyle & { text?: string; ink?: string; fs?: number; bold?: boolean; ta?: string; font?: string }, dpi = 200): Promise<{ data: Uint8Array; type: "png"; w: number; h: number } | null> {
  const scale = dpi / 25.4;
  const pad = shapePaint(s).sw;
  const W = Math.max(1, Math.round((s.w + pad * 2) * scale));
  const H = Math.max(1, Math.round((s.h + pad * 2) * scale));
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const svg = shapeSvg(s, { w: s.w * scale, h: s.h * scale });
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  try {
    await img.decode();
  } catch {
    return null;
  }
  ctx.drawImage(img, pad * scale, pad * scale, s.w * scale, s.h * scale);
  if (s.text?.trim()) {
    const fsPx = ((s.fs || 18) * 25.4) / 72 * scale;
    ctx.fillStyle = shapeInk(s);
    ctx.font = `${s.bold ? "700 " : ""}${fsPx}px ${s.font || "Georgia, serif"}`;
    const al = textAlignOf(s.ta);
    ctx.textAlign = al;
    ctx.textBaseline = "middle";
    const maxW = s.w * scale * (isTextBox(s) ? 1 : 0.88);
    const lines: string[] = [];
    for (const para of s.text.split("\n")) {
      let cur = "";
      for (const word of para.split(/\s+/)) {
        const next = cur ? cur + " " + word : word;
        if (ctx.measureText(next).width > maxW && cur) {
          lines.push(cur);
          cur = word;
        } else cur = next;
      }
      lines.push(cur);
    }
    const lh = fsPx * 1.2;
    const y0 = isTextBox(s) ? pad * scale + fsPx * 0.1 + lh / 2 : H / 2 - ((lines.length - 1) * lh) / 2;
    const x = al === "left" ? (W - maxW) / 2 : al === "right" ? (W + maxW) / 2 : W / 2;
    lines.forEach((l, i) => ctx.fillText(l, x, y0 + i * lh));
  }
  const b64 = c.toDataURL("image/png").split(",")[1];
  const bin = atob(b64);
  const data = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
  return { data, type: "png", w: W, h: H };
}
