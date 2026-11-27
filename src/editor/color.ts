// Color del text i ressaltat d'un tros de text, com al Word.
// Al Markdown es desen com a HTML en línia, que Obsidian i la majoria d'editors mostren
// i que qualsevol altre editor conserva tal qual:
//   <span style="color:#b06c62">text</span>
//   <mark style="background:#f3de9c">text</mark>
import { Mark, type MarkdownToken } from "@tiptap/core";
import { normHex } from "../lib/page";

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
