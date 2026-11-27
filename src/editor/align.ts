// Alineació de paràgrafs i títols: esquerra (per defecte), centre, dreta i justificat.
// Al fitxer es desa com a bloc llegible, que qualsevol editor Markdown mostra com a text normal:
//   ::: align=center
//   Text centrat
//   :::
// Només s'aplica als blocs de primer nivell; dins de llistes i cites es manté l'alineació del bloc.
import { Extension, Node, type JSONContent, type MarkdownToken } from "@tiptap/core";
import Heading from "@tiptap/extension-heading";
import Paragraph from "@tiptap/extension-paragraph";

export type Align = "left" | "center" | "right" | "justify";
export const ALIGNS: Align[] = ["left", "center", "right", "justify"];

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    textAlign: { setTextAlign: (a: Align) => ReturnType };
  }
}

const TYPES = ["paragraph", "heading"];
const valid = (v: unknown): Align | null => (v === "center" || v === "right" || v === "justify" ? v : null);

export const TextAlign = Extension.create({
  name: "textAlign",
  addGlobalAttributes() {
    return [
      {
        types: TYPES,
        attributes: {
          textAlign: {
            default: null,
            parseHTML: (el) => valid((el as HTMLElement).style.textAlign),
            renderHTML: (attrs) => (attrs.textAlign ? { style: `text-align: ${attrs.textAlign}` } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setTextAlign:
        (a) =>
        ({ state, tr, dispatch }) => {
          const { from, to } = state.selection;
          let changed = false;
          state.doc.forEach((node, pos) => {
            const end = pos + node.nodeSize;
            if (end < from || pos > to || !TYPES.includes(node.type.name)) return;
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, textAlign: a === "left" ? null : a });
            changed = true;
          });
          if (changed && dispatch) dispatch(tr);
          return changed;
        },
    };
  },
  addKeyboardShortcuts() {
    return {
      "Mod-Shift-l": () => this.editor.commands.setTextAlign("left"),
      "Mod-Shift-e": () => this.editor.commands.setTextAlign("center"),
      "Mod-Shift-r": () => this.editor.commands.setTextAlign("right"),
      "Mod-Shift-j": () => this.editor.commands.setTextAlign("justify"),
    };
  },
});

const wrap = (node: JSONContent, md: string) => {
  const a = valid(node.attrs?.textAlign);
  // Un paràgraf buit alineat no aporta res i deixaria un bloc buit al fitxer.
  return a && md.trim() ? `::: align=${a}\n${md}\n:::` : md;
};

/** Paràgraf i títol que, si estan alineats, es desen dins del bloc `::: align`. */
export const AlignedParagraph = Paragraph.extend({
  renderMarkdown(node, h, ctx) {
    return wrap(node, this.parent?.(node, h, ctx) ?? "");
  },
});
export const AlignedHeading = Heading.extend({
  renderMarkdown(node, h, ctx) {
    return wrap(node, this.parent?.(node, h, ctx) ?? "");
  },
});

/** Només per llegir el bloc `::: align=…`; els fills queden com a paràgrafs o títols amb l'atribut. */
export const AlignBlock = Node.create({
  name: "alignBlock",
  group: "block",
  content: "block+",
  parseHTML: () => [],
  renderHTML: () => ["div", 0],
  markdownTokenizer: {
    name: "alignBlock",
    level: "block",
    start: (src: string) => src.search(/^ {0,3}::: ?align=/m),
    tokenize: (src, _tokens, lexer) => {
      const m = /^ {0,3}::: ?align=(left|center|right|justify)[ \t]*\n([\s\S]*?)\n {0,3}:::[ \t]*(?:\n+|$)/.exec(src);
      if (!m) return undefined;
      return { type: "alignBlock", raw: m[0], align: m[1], tokens: lexer.blockTokens(m[2]) } as never;
    },
  },
  parseMarkdown: (token: MarkdownToken, helpers) => {
    const t = token as MarkdownToken & { align: string; tokens?: MarkdownToken[] };
    const a = valid(t.align);
    const kids = helpers.parseChildren(t.tokens || []) as JSONContent[];
    return kids.map((k) => (k.type && TYPES.includes(k.type) && a ? { ...k, attrs: { ...(k.attrs || {}), textAlign: a } } : k));
  },
});

/** Dins d'una taula: la taula, la fila i la columna on hi ha el cursor. */
function tableCell(e: import("@tiptap/core").Editor) {
  const $f = e.state.selection.$from;
  for (let d = $f.depth; d > 0; d--) {
    const n = $f.node(d);
    if (n.type.name === "tableCell" || n.type.name === "tableHeader") {
      if (d < 2) return null;
      return { cell: n, col: $f.index(d - 1), tableDepth: d - 2, $f };
    }
  }
  return null;
}

/** Alineació de la columna on hi ha el cursor, o null si no és dins d'una taula. */
export function columnAlign(e: import("@tiptap/core").Editor): Align | null {
  const c = tableCell(e);
  if (!c) return null;
  return valid(c.cell.attrs.align) ?? "left";
}

/** Alinea tota la columna (al Markdown es desa a la línia de separació: `:--`, `:-:`, `--:`). */
export function setColumnAlign(e: import("@tiptap/core").Editor, a: Align) {
  const c = tableCell(e);
  if (!c) return false;
  const table = c.$f.node(c.tableDepth);
  const tablePos = c.tableDepth === 0 ? 0 : c.$f.before(c.tableDepth);
  const tr = e.state.tr;
  table.forEach((row, rowOff) => {
    let cellPos = tablePos + 1 + rowOff + 1;
    row.forEach((cell, _o, i) => {
      // Les taules Markdown només admeten esquerra, centre i dreta.
      if (i === c.col) tr.setNodeMarkup(cellPos, undefined, { ...cell.attrs, align: a === "center" || a === "right" ? a : null });
      cellPos += cell.nodeSize;
    });
  });
  e.view.dispatch(tr);
  e.commands.focus();
  return true;
}
