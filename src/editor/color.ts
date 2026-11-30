// Color del text i ressaltat d'un tros de text, com al Word.
// Al Markdown es desen com a HTML en línia, que Obsidian i la majoria d'editors mostren
// i que qualsevol altre editor conserva tal qual:
//   <span style="color:#b06c62">text</span>
//   <mark style="background:#f3de9c">text</mark>
import { Mark, type MarkdownToken } from "@tiptap/core";
import { normHex } from "../lib/page";
import { t } from "../i18n";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    textColor: {
      setTextColor: (color: string) => ReturnType;
      unsetTextColor: () => ReturnType;
    };
    highlight: {
      setHighlight: (color: string) => ReturnType;
      unsetHighlight: () => ReturnType;
    };
    fontSize: {
      setFontSize: (em: number) => ReturnType;
      unsetFontSize: () => ReturnType;
    };
  }
}

/** Accepta #rgb, #rrggbb i rgb(r, g, b) (el que retorna el navegador). Torna #rrggbb en minúscules. */
export function toHex(v: string | null | undefined): string | null {
  if (!v) return null;
  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(v.trim());
  if (m) return "#" + m.slice(1, 4).map((n) => Math.min(255, +n).toString(16).padStart(2, "0")).join("");
  return normHex(v);
}

/** Lluminositat relativa (WCAG) d'un color #rrggbb. */
export function luminance(hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** Troba l'etiqueta de tancament que correspon a la d'obertura, tenint en compte les que hi ha dins. */
function matchClose(src: string, from: number, tag: string) {
  const re = new RegExp(`<${tag}\\b[^>]*>|</${tag}>`, "gi");
  re.lastIndex = from;
  let depth = 1;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    depth += m[0][1] === "/" ? -1 : 1;
    if (depth === 0) return m.index;
  }
  return -1;
}

type ColorToken = MarkdownToken & { color?: string; tokens?: MarkdownToken[] };

function tokenizer(name: string, tag: string, prop: string) {
  const open = new RegExp(`^<${tag}\\s+style\\s*=\\s*"\\s*${prop}\\s*:\\s*([^";]+?)\\s*;?\\s*"\\s*>`, "i");
  return {
    name,
    level: "inline" as const,
    start: (src: string) => src.search(new RegExp(`<${tag}\\s`, "i")),
    tokenize: (src: string, _t: MarkdownToken[], lexer: { inlineTokens: (s: string) => MarkdownToken[] }) => {
      const m = open.exec(src);
      if (!m) return undefined;
      const color = toHex(m[1]);
      if (!color) return undefined;
      const end = matchClose(src, m[0].length, tag);
      if (end < 0) return undefined;
      const inner = src.slice(m[0].length, end);
      return { type: name, raw: src.slice(0, end + tag.length + 3), color, tokens: lexer.inlineTokens(inner) } as never;
    },
  };
}

export const TextColor = Mark.create({
  name: "textColor",
  // Per sobre de negreta i cursiva: el color embolcalla el format, no al revés.
  priority: 1100,

  addAttributes() {
    return { color: { default: null } };
  },

  parseHTML() {
    return [
      {
        tag: "span[style]",
        getAttrs: (el) => {
          const c = toHex((el as HTMLElement).style.color);
          return c ? { color: c } : false;
        },
      },
    ];
  },

  renderHTML({ mark }) {
    const c = mark.attrs.color as string;
    // --tc permet aclarir el color al tema fosc de la vista Flux sense tocar el que es desa.
    return ["span", { "data-color": c, style: `color:${c};--tc:${c}` }, 0];
  },

  markdownTokenizer: tokenizer("textColor", "span", "color"),
  parseMarkdown: (token, h) => h.applyMark("textColor", h.parseInline((token as ColorToken).tokens || []), { color: (token as ColorToken).color }),
  renderMarkdown: (node, h) => `<span style="color:${node.attrs?.color}">${h.renderChildren(node)}</span>`,

  addCommands() {
    return {
      setTextColor:
        (color) =>
        ({ commands }) => {
          const c = toHex(color);
          return c ? commands.setMark(this.name, { color: c }) : false;
        },
      unsetTextColor:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name, { extendEmptyMarkRange: true }),
    };
  },
});

export const Highlight = Mark.create({
  name: "highlight",
  priority: 1101,

  addAttributes() {
    return { color: { default: null } };
  },

  parseHTML() {
    return [
      {
        tag: "mark",
        getAttrs: (el) => ({ color: toHex((el as HTMLElement).style.backgroundColor) ?? DEFAULT_HIGHLIGHT }),
      },
    ];
  },

  renderHTML({ mark }) {
    const c = (mark.attrs.color as string) || DEFAULT_HIGHLIGHT;
    // El text sobre el ressaltat sempre s'ha de llegir: fosc sobre colors clars, clar sobre colors foscos.
    const ink = luminance(c) > 0.35 ? "#2c2721" : "#fbf8f2";
    return ["mark", { "data-hl": c, style: `background:${c};color:${ink}` }, 0];
  },

  markdownTokenizer: tokenizer("highlight", "mark", "background(?:-color)?"),
  parseMarkdown: (token, h) => h.applyMark("highlight", h.parseInline((token as ColorToken).tokens || []), { color: (token as ColorToken).color }),
  renderMarkdown: (node, h) => `<mark style="background:${node.attrs?.color || DEFAULT_HIGHLIGHT}">${h.renderChildren(node)}</mark>`,

  addCommands() {
    return {
      setHighlight:
        (color) =>
        ({ commands }) => {
          const c = toHex(color);
          return c ? commands.setMark(this.name, { color: c }) : false;
        },
      unsetHighlight:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name, { extendEmptyMarkRange: true }),
    };
  },
});

export const DEFAULT_HIGHLIGHT = "#f3de9c";
/** Mostres: la tinta, els colors de la marca i un vermell per corregir. */
export const TEXT_COLORS = ["#2c2721", "#47705f", "#5f7896", "#8a6e93", "#b06c62", "#b5873a", "#a8322d"];
/** Ressaltats clars, perquè el text de sobre sempre es llegeixi. */
export const HIGHLIGHTS = ["#f3de9c", "#dce7df", "#f3d9d1", "#dbe4ef", "#e9dff0"];

/* ---------- Mida del text ---------- */
// La mida va en «em», en proporció a la lletra del document: si a la pestanya Pàgina passes de 11 a 12 pt,
// el text gran es fa gran en proporció. Al Markdown: <span style="font-size:1.4em">text</span>.

/** Mides que es poden triar (en proporció a la lletra del document). */
export const FONT_SIZES: [number, string][] = [
  [0.8, t("Petita")],
  [1.25, t("Gran")],
  [1.6, t("Molt gran")],
  [2.2, t("Enorme")],
];

/** «1.4em», «140%» o «14pt» (respecte d'una base) → proporció entre 0,5 i 4, arrodonida a 0,05. */
export function toEm(v: string | null | undefined, basePt = 11.5): number | null {
  const m = /^\s*([\d.]+)\s*(em|rem|%|pt|px)?\s*$/i.exec(v ?? "");
  if (!m) return null;
  let n = parseFloat(m[1]);
  const u = (m[2] || "em").toLowerCase();
  if (u === "%") n /= 100;
  else if (u === "pt") n /= basePt;
  else if (u === "px") n /= (basePt * 96) / 72;
  if (!Number.isFinite(n) || n <= 0) return null;
  const r = Math.round(Math.min(4, Math.max(0.5, n)) * 20) / 20;
  return r === 1 ? null : r;
}

export const FontSize = Mark.create({
  name: "fontSize",
  priority: 1090,

  addAttributes() {
    return { size: { default: null } };
  },

  parseHTML() {
    return [
      {
        tag: "span[style]",
        getAttrs: (el) => {
          const v = toEm((el as HTMLElement).style.fontSize);
          return v ? { size: v } : false;
        },
      },
    ];
  },

  renderHTML({ mark }) {
    return ["span", { "data-fs": String(mark.attrs.size), style: `font-size:${mark.attrs.size}em` }, 0];
  },

  markdownTokenizer: {
    name: "fontSize",
    level: "inline" as const,
    start: (src: string) => src.search(/<span\s+style\s*=\s*"\s*font-size/i),
    tokenize: (src: string, _t: MarkdownToken[], lexer: { inlineTokens: (s: string) => MarkdownToken[] }) => {
      const m = /^<span\s+style\s*=\s*"\s*font-size\s*:\s*([^";]+?)\s*;?\s*"\s*>/i.exec(src);
      if (!m) return undefined;
      const size = toEm(m[1]);
      if (!size) return undefined;
      const end = matchClose(src, m[0].length, "span");
      if (end < 0) return undefined;
      return { type: "fontSize", raw: src.slice(0, end + 7), size, tokens: lexer.inlineTokens(src.slice(m[0].length, end)) } as never;
    },
  },
  parseMarkdown: (token, h) => h.applyMark("fontSize", h.parseInline((token as MarkdownToken & { tokens?: MarkdownToken[] }).tokens || []), { size: (token as MarkdownToken & { size?: number }).size }),
  renderMarkdown: (node, h) => `<span style="font-size:${node.attrs?.size}em">${h.renderChildren(node)}</span>`,

  addCommands() {
    return {
      setFontSize:
        (em) =>
        ({ commands }) =>
          em && em !== 1 ? commands.setMark(this.name, { size: Math.round(em * 20) / 20 }) : commands.unsetMark(this.name, { extendEmptyMarkRange: true }),
      unsetFontSize:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name, { extendEmptyMarkRange: true }),
    };
  },
});
