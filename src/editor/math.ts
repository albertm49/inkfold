// Equacions en LaTeX, dibuixades amb KaTeX. Al fitxer, com a pandoc i Obsidian:
//   en línia:   la massa $E = mc^2$ és…
//   destacada:  $$
//               \int_0^1 x^2\,dx = \tfrac13
//               $$ {#eq:integral}
// Una equació destacada amb etiqueta es numera sola, (1), (2)…, i s'hi pot fer referència amb @eq:integral.
import { InputRule, Node, type MarkdownToken } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { t } from "../i18n";

type Katex = typeof import("katex").default;
let K: Katex | null = null;
let loading: Promise<Katex> | null = null;

/** KaTeX es carrega la primera vegada que un document té una equació. */
export function loadKatex(): Promise<Katex> {
  if (K) return Promise.resolve(K);
  loading ??= Promise.all([import("katex"), import("katex/dist/katex.min.css")]).then(([m]) => (K = m.default));
  return loading;
}
export const katexReady = () => K;

/** Dibuixa la fórmula dins de l'element. Si KaTeX encara no hi és, posa el text i la dibuixa quan arriba. */
export function renderMath(el: HTMLElement, latex: string, display: boolean) {
  const src = latex.trim();
  if (!src) {
    el.textContent = display ? t("Equació buida: fes-hi clic per escriure-la") : "∅";
    el.classList.add("empty");
    return;
  }
  el.classList.remove("empty");
  if (!K) {
    el.textContent = src;
    void loadKatex().then(() => el.isConnected && renderMath(el, latex, display));
    return;
  }
  try {
    K.render(src, el, { displayMode: display, throwOnError: false, strict: "ignore", trust: false, output: "htmlAndMathml" });
  } catch {
    el.textContent = src;
  }
}

/** La fórmula en MathML (per passar-la a Word). */
export async function mathml(latex: string, display: boolean): Promise<string> {
  const k = await loadKatex();
  return k.renderToString(latex.trim() || "\\,", { displayMode: display, throwOnError: false, strict: "ignore", output: "mathml" });
}

export const cleanEqLabel = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

/** Els números de les equacions destacades amb etiqueta, en l'ordre del document. */
export function equationNumbers(doc: PMNode) {
  const m = new Map<string, number>();
  let n = 0;
  doc.descendants((node) => {
    if (node.type.name === "mathBlock" && node.attrs.label) m.set(String(node.attrs.label), ++n);
  });
  return m;
}

/** Sembla una fórmula: sense espais («$x$»), o amb algun signe de LaTeX («$E = mc^2$»). Així «$10, total 15$» no ho és. */
export const looksLikeMath = (s: string) => !/\s/.test(s) || /[\\^_={}+*/<>|-]/.test(s);

const editEvent = (pos: number) => window.dispatchEvent(new CustomEvent("inkfold:math-edit", { detail: { pos } }));

/* ---------- En línia ---------- */

export const MathInline = Node.create({
  name: "mathInline",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return { latex: { default: "" } };
  },
  parseHTML() {
    return [{ tag: "span[data-math]", getAttrs: (el) => ({ latex: (el as HTMLElement).dataset.math ?? "" }) }];
  },
  renderHTML({ node }) {
    return ["span", { "data-math": node.attrs.latex, class: "qmath" }, node.attrs.latex];
  },
  renderText: ({ node }) => `$${node.attrs.latex}$`,

  addNodeView() {
    return ({ node, getPos }) => {
      const dom = document.createElement("span");
      dom.className = "qmath";
      dom.contentEditable = "false";
      dom.title = t("Fes clic per editar l'equació");
      let cur = node.attrs.latex as string;
      renderMath(dom, cur, false);
      dom.addEventListener("click", () => {
        const p = typeof getPos === "function" ? getPos() : undefined;
        if (p != null) editEvent(p);
      });
      return {
        dom,
        update: (n) => {
          if (n.type.name !== "mathInline") return false;
          if (n.attrs.latex !== cur) renderMath(dom, (cur = n.attrs.latex), false);
          return true;
        },
        ignoreMutation: () => true,
      };
    };
  },

  addInputRules() {
    // «$x^2$» seguit d'un espai o d'un signe es converteix en equació. «$5 i $10» no (no pot acabar amb espai ni començar amb xifra després).
    return [
      new InputRule({
        find: /(?:^|[\s(])(\$([^\s$](?:[^$]*[^\s$])?)\$)$/,
        handler: ({ state, range, match }) => {
          if (!looksLikeMath(match[2])) return null;
          const start = range.from + match[0].length - match[1].length;
          state.tr.replaceWith(start, range.to, this.type.create({ latex: match[2] }));
        },
      }),
    ];
  },

  markdownTokenizer: {
    name: "mathInline",
    level: "inline",
    start: (src: string) => src.search(/\$[^\s$]/),
    tokenize: (src: string) => {
      // Com pandoc: sense espai just després del primer $ ni just abans del segon, i el segon no va seguit d'una xifra.
      const m = /^\$(?!\$)((?:\\.|[^\\$\n])*?[^\s\\$]|[^\s\\$])\$(?!\d)/.exec(src);
      if (!m || !looksLikeMath(m[1])) return undefined;
      return { type: "mathInline", raw: m[0], latex: m[1] } as never;
    },
  },
  parseMarkdown: (token: MarkdownToken) => ({ type: "mathInline", attrs: { latex: (token as MarkdownToken & { latex: string }).latex } }),
  renderMarkdown: (node) => `$${String(node.attrs?.latex ?? "").replace(/\n/g, " ")}$`,
});

/* ---------- Destacada ---------- */

export const MathBlock = Node.create({
  name: "mathBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return { latex: { default: "" }, label: { default: "" } };
  },
  parseHTML() {
    return [{ tag: "div[data-math]", getAttrs: (el) => ({ latex: (el as HTMLElement).dataset.math ?? "", label: cleanEqLabel((el as HTMLElement).dataset.label) }) }];
  },
  renderHTML({ node }) {
    return ["div", { "data-math": node.attrs.latex, "data-label": node.attrs.label, class: "qmath-block" }, node.attrs.latex];
  },
  renderText: ({ node }) => `$$${node.attrs.latex}$$`,

  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement("div");
      dom.className = "qmath-block";
      dom.contentEditable = "false";
      dom.title = t("Fes clic per editar l'equació");
      const body = document.createElement("div");
      body.className = "qmath-body";
      const num = document.createElement("span");
      num.className = "qmath-num";
      dom.append(body, num);
      let cur = node.attrs.latex as string;
      let label = node.attrs.label as string;
      const number = () => {
        const n = label ? equationNumbers(editor.state.doc).get(label) : undefined;
        num.textContent = n ? `(${n})` : "";
        num.hidden = !n;
      };
      renderMath(body, cur, true);
      number();
      const onTx = () => number();
      editor.on("update", onTx);
      dom.addEventListener("click", () => {
        const p = typeof getPos === "function" ? getPos() : undefined;
        if (p != null) editEvent(p);
      });
      return {
        dom,
        update: (n) => {
          if (n.type.name !== "mathBlock") return false;
          if (n.attrs.latex !== cur) renderMath(body, (cur = n.attrs.latex), true);
          label = n.attrs.label;
          number();
          return true;
        },
        ignoreMutation: () => true,
        destroy: () => void editor.off("update", onTx),
      };
    };
  },

  markdownTokenizer: {
    name: "mathBlock",
    level: "block",
    start: (src: string) => src.search(/^ {0,3}\$\$/m),
    tokenize: (src: string) => {
      const m = /^ {0,3}\$\$([\s\S]+?)\$\$[ \t]*(?:\{#eq:([\w-]+)\})?[ \t]*(?:\n+|$)/.exec(src);
      if (!m) return undefined;
      return { type: "mathBlock", raw: m[0], latex: m[1].trim(), label: cleanEqLabel(m[2]) } as never;
    },
  },
  parseMarkdown: (token: MarkdownToken) => {
    const tk = token as MarkdownToken & { latex: string; label: string };
    return { type: "mathBlock", attrs: { latex: tk.latex, label: tk.label } };
  },
  renderMarkdown: (node) => {
    const a = node.attrs as { latex?: string; label?: string };
    return `$$\n${String(a.latex ?? "").trim()}\n$$${a.label ? ` {#eq:${a.label}}` : ""}`;
  },
});

/** Una etiqueta lliure per a una equació nova (eq-1, eq-2…). */
export function freeEqLabel(doc: PMNode) {
  const taken = new Set<string>();
  doc.descendants((n) => {
    if (n.type.name === "mathBlock" && n.attrs.label) taken.add(String(n.attrs.label));
  });
  let i = 1;
  while (taken.has(`eq-${i}`)) i++;
  return `eq-${i}`;
}
