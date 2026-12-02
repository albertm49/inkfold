// Capa lliure: text escrit on vulguis del full, ancorat al full (no al paràgraf).
// Al fitxer és un bloc llegible:
//   ::: free page=2 x=140 y=30 w=50
//   El text de la nota
//   :::
// Les mides són en mil·límetres des de la cantonada superior esquerra del full.
// No ocupa lloc al flux del text: a la vista de pàgina es dibuixa a sobre del full,
// i a la vista Flux es veu com una fitxa petita.
import { Node, type MarkdownToken } from "@tiptap/core";
import { t } from "../i18n";
import { normHex } from "../lib/page";
import { isShape } from "../lib/shapes";

/** `src`: imatge lliure (en lloc de text). Al fitxer, el bloc conté la imatge en Markdown: `![alt](adjunts/foto.png)`.
 *  Com a Word: `back` la posa darrere del text; `z`, l'ordre entre els elements lliures (més gran, més amunt);
 *  `op`, l'opacitat (1 = opaca); `rot`, el gir en graus. Al fitxer només hi surten si no són els per defecte. */
export type FreeBoxAttrs = { id: string; page: number; x: number; y: number; w: number; text: string; src?: string; alt?: string; back?: boolean; z?: number; op?: number; rot?: number } & ShapeAttrs;

/** Forma (`shape=rect`…): `h` alçada en mm, `fill`/`stroke` colors (#rrggbb o «none»), `sw` gruix del contorn en mm,
 *  i el text de dins: `ink` color, `fs` mida en punts, `bold`. */
export type ShapeAttrs = { shape?: string; h?: number; fill?: string; stroke?: string; sw?: number; ink?: string; fs?: number; bold?: boolean; ta?: string };

const color = (v: string | undefined) => (v === "none" ? "none" : normHex(v) ?? "");

const IMG = /^!\[((?:\\.|[^\]\\])*)\]\(\s*(<[^>\n]+>|[^\s)]+)\s*\)\s*$/;

export const newFreeId = () => Math.random().toString(36).slice(2, 10);

const num = (v: string | undefined, d: number, lo: number, hi: number) => {
  const n = parseFloat(v ?? "");
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const round = (n: number) => Math.round(n * 10) / 10;

/** Llegeix `page=2 x=140 y=30 w=50` (i, si n'hi ha, `id=…`). */
export function parseFreeAttrs(s: string): Omit<FreeBoxAttrs, "text"> {
  const kv: Record<string, string> = {};
  for (const m of s.matchAll(/(\w+)=("([^"]*)"|\S+)/g)) kv[m[1]] = m[3] ?? m[2];
  return {
    id: /^[\w-]{1,40}$/.test(kv.id || "") ? kv.id : newFreeId(),
    page: Math.round(num(kv.page, 1, 1, 9999)),
    x: num(kv.x, 20, -50, 1000),
    y: num(kv.y, 20, -50, 1000),
    w: num(kv.w, 60, 4, 1000),
    back: kv.back === "1" || kv.back === "true",
    z: Math.round(num(kv.z, 0, -999, 999)),
    op: num(kv.op, 1, 0.05, 1),
    rot: num(kv.rot, 0, -180, 180),
    shape: isShape(kv.shape) ? kv.shape : "",
    h: num(kv.h, 0, 0, 1000),
    fill: color(kv.fill),
    stroke: color(kv.stroke),
    sw: num(kv.sw, 0, 0, 50),
    ink: color(kv.ink),
    fs: num(kv.fs, 0, 0, 400),
    bold: kv.bold === "1" || kv.bold === "true",
    ta: kv.ta === "l" || kv.ta === "r" ? kv.ta : "",
  };
}

/** La part opcional dels atributs (només el que no és per defecte). */
function extraAttrs(a: Partial<FreeBoxAttrs>) {
  const out: string[] = [];
  if (a.back) out.push("back=1");
  if (a.z) out.push(`z=${Math.round(a.z)}`);
  if (a.op != null && a.op < 1) out.push(`op=${Math.round(a.op * 100) / 100}`);
  if (a.rot) out.push(`rot=${round(a.rot)}`);
  if (a.shape) {
    out.push(`shape=${a.shape}`);
    if (a.h) out.push(`h=${round(a.h)}`);
    if (a.fill) out.push(`fill=${a.fill}`);
    if (a.stroke) out.push(`stroke=${a.stroke}`);
    if (a.sw) out.push(`sw=${round(a.sw)}`);
    if (a.ink) out.push(`ink=${a.ink}`);
    if (a.fs) out.push(`fs=${round(a.fs)}`);
    if (a.bold) out.push("bold=1");
    if (a.ta) out.push(`ta=${a.ta}`);
  }
  return out.length ? " " + out.join(" ") : "";
}

/** Una línia que fos només `:::` tancaria el bloc abans d'hora: s'escapa amb una barra. */
export const escapeFree = (t: string) => t.replace(/^(\\*):::[ \t]*$/gm, "\\$1:::");
export const unescapeFree = (t: string) => t.replace(/^\\(\\*:::[ \t]*)$/gm, "$1");

export function freeToMarkdown(a: FreeBoxAttrs) {
  const body = a.src ? `![${(a.alt || "").replace(/[[\]\\]/g, (c) => "\\" + c)}](${a.src.replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29")})` : escapeFree(a.text || "");
  return `::: free page=${a.page} x=${round(a.x)} y=${round(a.y)} w=${round(a.w)} id=${a.id}${extraAttrs(a)}\n${body}\n:::`;
}

/** Si el text del bloc és només una imatge, és una imatge lliure. */
export function freeImageOf(text: string): { src: string; alt: string } | null {
  const m = IMG.exec(text.trim());
  if (!m) return null;
  let src = m[2].startsWith("<") ? m[2].slice(1, -1) : m[2];
  try {
    if (!/^(https?:|data:)/i.test(src)) src = decodeURI(src);
  } catch {
    /* es queda tal com és */
  }
  return { src, alt: m[1].replace(/\\([[\]\\])/g, "$1") };
}

export const FreeBox = Node.create({
  name: "freeBox",
  group: "block",
  atom: true,
  selectable: false,
  draggable: false,

  addAttributes() {
    return {
      id: { default: "" },
      page: { default: 1 },
      x: { default: 20 },
      y: { default: 20 },
      w: { default: 60 },
      text: { default: "" },
      src: { default: "" },
      alt: { default: "" },
      back: { default: false },
      z: { default: 0 },
      op: { default: 1 },
      rot: { default: 0 },
      shape: { default: "" },
      h: { default: 0 },
      fill: { default: "" },
      stroke: { default: "" },
      sw: { default: 0 },
      ink: { default: "" },
      fs: { default: 0 },
      bold: { default: false },
      ta: { default: "" },
    };
  },

  parseHTML() {
    return [
      {
        tag: "aside[data-free]",
        getAttrs: (el) => {
          const e = el as HTMLElement;
          return { ...parseFreeAttrs(e.dataset.free || ""), text: e.textContent || "" };
        },
      },
    ];
  },
  renderHTML({ node }) {
    const a = node.attrs as FreeBoxAttrs;
    return [
      "aside",
      { "data-free": `page=${a.page} x=${a.x} y=${a.y} w=${a.w} id=${a.id}${extraAttrs(a)}`, class: "freechip", contenteditable: "false", "data-label": a.src ? t("Imatge lliure · full {n}", { n: a.page }) : a.shape ? t("Forma · full {n}", { n: a.page }) : t("Nota lliure · full {n}", { n: a.page }) },
      a.src ? a.alt || a.src.split("/").pop() || "" : a.text || (a.shape ? "◆" : "(buida)"),
    ];
  },
  renderText: () => "",

  markdownTokenizer: {
    name: "freeBox",
    level: "block",
    start: (src: string) => src.search(/^ {0,3}::: ?free\b/m),
    tokenize: (src: string) => {
      const m = /^ {0,3}::: ?free\b([^\n]*)\n([\s\S]*?)\n {0,3}:::[ \t]*(?:\n+|$)/.exec(src);
      if (!m) return undefined;
      return { type: "freeBox", raw: m[0], attrsSrc: m[1], text: m[2] } as never;
    },
  },
  parseMarkdown: (token: MarkdownToken) => {
    const t = token as MarkdownToken & { attrsSrc: string; text: string };
    const at = parseFreeAttrs(t.attrsSrc);
    if (at.shape) return { type: "freeBox", attrs: { ...at, text: unescapeFree(t.text) } };
    const img = freeImageOf(t.text);
    if (img) return { type: "freeBox", attrs: { ...parseFreeAttrs(t.attrsSrc), text: "", ...img } };
    return { type: "freeBox", attrs: { ...parseFreeAttrs(t.attrsSrc), text: unescapeFree(t.text) } };
  },
  renderMarkdown: (node: { attrs?: Partial<FreeBoxAttrs> }) => freeToMarkdown({ id: newFreeId(), page: 1, x: 20, y: 20, w: 60, text: "", ...(node.attrs as object) } as FreeBoxAttrs),
});
