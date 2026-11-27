// Columnes: un bloc amb dues o tres columnes de text una al costat de l'altra.
// Al fitxer és la sintaxi de «fenced divs» de Pandoc, que Pandoc també converteix a Word i a diapositives:
//   :::: {.columns}
//   ::: {.column}
//   Text de l'esquerra
//   :::
//   ::: {.column}
//   Text de la dreta
//   :::
//   ::::
// A la vista Pàgina és un bloc que no es parteix: si no cap, passa sencer al full següent.
import { Node, type JSONContent, type MarkdownToken } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    columns: { insertColumns: (n?: number) => ReturnType };
  }
}

const OPEN_COLS = /^ {0,3}::::+ ?(?:\{\.columns[^}]*\}|columns)[ \t]*$/;
const CLOSE_COLS = /^ {0,3}::::+[ \t]*$/;
const OPEN_COL = /^ {0,3}::: ?(?:\{\.column[^}]*\}|column)[ \t]*$/;
const OPEN_ANY = /^ {0,3}:::+ ?\S/;
const CLOSE_ANY = /^ {0,3}:::[ \t]*$/;

/** Llegeix el bloc de columnes del principi de `src`: el text cru i el contingut de cada columna. */
export function scanColumns(src: string): { raw: string; cols: string[] } | null {
  const lines = src.split("\n");
  if (!OPEN_COLS.test(lines[0] ?? "")) return null;
  const cols: string[] = [];
  let cur: string[] | null = null;
  let depth = 0; // blocs `:::` niats dins d'una columna (signatura, alineació…)
  let fence = false;
  for (let i = 1; i < lines.length; i++) {
    const l = lines[i];
    if (cur && /^ {0,3}(```|~~~)/.test(l)) fence = !fence;
    if (!fence && !cur && CLOSE_COLS.test(l)) {
      let end = i + 1;
      while (end < lines.length && lines[end].trim() === "") end++;
      return cols.length ? { raw: lines.slice(0, end).join("\n") + (end < lines.length ? "\n" : ""), cols } : null;
    }
    if (fence) {
      cur?.push(l);
      continue;
    }
    if (!cur) {
      if (OPEN_COL.test(l)) cur = [];
      else if (l.trim() !== "") return null;
      continue;
    }
    if (CLOSE_ANY.test(l)) {
      if (depth === 0) {
        cols.push(cur.join("\n"));
        cur = null;
        continue;
      }
      depth--;
    } else if (OPEN_ANY.test(l) && !CLOSE_COLS.test(l)) depth++;
    cur.push(l);
  }
  return null;
}

export const Column = Node.create({
  name: "column",
  content: "block+",
  isolating: true,
  defining: true,
  parseHTML: () => [{ tag: "div[data-column]" }],
  renderHTML: () => ["div", { "data-column": "", class: "qcol" }, 0],
  renderMarkdown: (node, h) => `::: {.column}\n${h.renderChildren((node.content ?? []) as JSONContent[], "\n\n").trim()}\n:::`,
});

export const Columns = Node.create({
  name: "columns",
  group: "block",
  content: "column column column?",
  defining: true,

  parseHTML: () => [{ tag: "div[data-columns]" }],
  renderHTML: ({ node }) => ["div", { "data-columns": "", class: "qcols", style: `--n: ${node.childCount}` }, 0],

  addCommands() {
    return {
      insertColumns:
        (n = 2) =>
        ({ chain }) =>
          chain()
            .insertContent([{ type: "columns", content: Array.from({ length: n }, () => ({ type: "column", content: [{ type: "paragraph" }] })) }, { type: "paragraph" }])
            .run(),
    };
  },

  markdownTokenizer: {
    name: "columns",
    level: "block",
    start: (src: string) => src.search(/^ {0,3}::::+ ?(\{\.columns|columns)/m),
    tokenize: (src, _tokens, lexer) => {
      const r = scanColumns(src);
      if (!r || r.cols.length < 2) return undefined;
      return { type: "columns", raw: r.raw, cols: r.cols.slice(0, 3).map((c) => lexer.blockTokens(c)) } as never;
    },
  },
  parseMarkdown: (token: MarkdownToken, helpers) => {
    const t = token as MarkdownToken & { cols: MarkdownToken[][] };
    return {
      type: "columns",
      content: t.cols.map((toks) => {
        const kids = helpers.parseChildren(toks) as JSONContent[];
        return { type: "column", content: kids.length ? kids : [{ type: "paragraph" }] };
      }),
    };
  },
  renderMarkdown: (node, h) => `:::: {.columns}\n${h.renderChildren((node.content ?? []) as JSONContent[], "\n")}\n::::`,
});
