// Cites bibliogràfiques i bibliografia.
// - La cita és un node en línia amb la sintaxi de Pandoc (`[@ferrer2020, p. 23]`). El text que es veu
//   («(Ferrer, 2020, p. 23)» o «[1]») és una decoració calculada amb les fonts i l'estil del document,
//   de manera que és igual a Flux, a Pàgina, al PDF i a l'HTML.
// - La bibliografia és un bloc (`::: bibliography` … `:::`) amb les fonts citades, ordenades segons
//   l'estil. En desar s'hi escriu la llista a dins (perquè altres editors la mostrin) i en llegir s'ignora.
import { Node, type Editor, type MarkdownToken } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { bibEntry, bibOrder, isNumeric, citeLabel, citeToMarkdown, entryMarkdown, parseCite, yearSuffixes, type CiteItem, type CiteStyle, type Ref } from "../lib/cite";
import { t } from "../i18n";
import { applyCuts, registerList, renderLists, type ListView } from "./listblock";

/* ---------- Dades del document (fonts i estil) ---------- */

let refs: Ref[] = [];
let byId = new Map<string, Ref>();
let style: CiteStyle = "apa";
/** Lletres a, b… per a fonts del mateix autor i any (només en els estils d'autor i any). */
let suffixes = new Map<string, string>();
/** Entrada de la bibliografia amb l'estil i la lletra que toquen. */
export const entryOf = (r: Ref) => bibEntry(r, style, isNumeric(style) ? "" : (suffixes.get(r.id) ?? ""));

const labelKey = new PluginKey<DecorationSet>("citeLabels");

/** El document obert hi passa les seves fonts i l'estil. Refà les cites i la bibliografia. */
export function setCiteData(editor: Editor | null, r: Ref[], st: CiteStyle) {
  refs = r;
  byId = new Map(r.map((x) => [x.id, x]));
  style = st;
  suffixes = yearSuffixes(r);
  if (editor && !editor.isDestroyed) {
    const tr = editor.state.tr.setMeta(labelKey, true).setMeta("addToHistory", false);
    editor.view.dispatch(tr);
  }
  renderLists();
}

export const citeItemsOf = (n: PMNode): CiteItem[] => (Array.isArray(n.attrs.items) ? (n.attrs.items as CiteItem[]) : []);

/** Les claus citades, per ordre d'aparició (amb repeticions). */
export function citedIds(doc: PMNode): string[] {
  const out: string[] = [];
  doc.descendants((n) => {
    if (n.type.name === "citation") for (const i of citeItemsOf(n)) out.push(i.id);
  });
  return out;
}

/** Número de cada font en l'estil numèric (per ordre de primera cita). */
function numbering(doc: PMNode) {
  const m = new Map<string, number>();
  for (const id of citedIds(doc)) if (byId.has(id) && !m.has(id)) m.set(id, m.size + 1);
  return m;
}

function labels(doc: PMNode) {
  const num = numbering(doc);
  const decos: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== "citation") return;
    const { text, missing } = citeLabel(citeItemsOf(node), byId, style, num, suffixes);
    decos.push(
      Decoration.node(pos, pos + node.nodeSize, {
        "data-label": text,
        class: missing.length ? "missing" : "",
        title: missing.length ? t("No hi ha cap font amb la clau {keys}. Fes-hi clic per triar-la.", { keys: missing.join(", ") }) : t("Fes-hi clic per canviar la cita"),
      }),
    );
  });
  return DecorationSet.create(doc, decos);
}

/* ---------- Cita ---------- */

export const Citation = Node.create({
  name: "citation",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return { items: { default: [] } };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-cite]",
        getAttrs: (el) => ({ items: parseCite((el as HTMLElement).dataset.cite ?? "") ?? [] }),
      },
    ];
  },
  renderHTML({ node }) {
    return ["span", { class: "cite", "data-cite": citeToMarkdown(citeItemsOf(node)).slice(1, -1) }];
  },
  renderText: ({ node }) => citeToMarkdown(citeItemsOf(node)),

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: labelKey,
        state: {
          init: (_c, s) => labels(s.doc),
          apply: (tr, old) => (tr.docChanged || tr.getMeta(labelKey) ? labels(tr.doc) : old),
        },
        props: { decorations: (s) => labelKey.getState(s) },
      }),
    ];
  },

  markdownTokenizer: {
    name: "citation",
    level: "inline",
    start: (src: string) => src.indexOf("[@"),
    tokenize: (src: string) => {
      const m = /^\[(-?@[^\]\n]+)\](?![([]|:[ \t]+\S+[ \t]*(?:\n|$))/.exec(src);
      if (!m) return undefined;
      const items = parseCite(m[1]);
      if (!items) return undefined;
      return { type: "citation", raw: m[0], items } as never;
    },
  },
  parseMarkdown: (token: MarkdownToken) => ({ type: "citation", attrs: { items: (token as MarkdownToken & { items: CiteItem[] }).items } }),
  renderMarkdown: (node: { attrs?: { items?: CiteItem[] } }) => citeToMarkdown(node.attrs?.items ?? []),
});

/* ---------- Bibliografia ---------- */

let mdDoc: PMNode | null = null;

/** Fa que les bibliografies que es desin dins de `fn` portin la llista de les fonts citades a `doc`. */
export function withBibDoc<T>(doc: PMNode, fn: () => T): T {
  mdDoc = doc;
  try {
    return fn();
  } finally {
    mdDoc = null;
  }
}

/** Fonts que surten a la bibliografia, en ordre. */
export function bibRefs(doc: PMNode): Ref[] {
  return bibOrder(citedIds(doc), refs, style).map((id) => byId.get(id)!);
}

export const Bibliography = Node.create({
  name: "bibliography",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  parseHTML() {
    return [{ tag: "section[data-bib]" }];
  },
  renderHTML() {
    return ["section", { "data-bib": "", class: "qbib" }];
  },
  renderText: () => "",

  addNodeView() {
    return ({ editor, getPos }) => {
      const dom = document.createElement("section");
      dom.className = "qbib";
      dom.dataset.bib = "";
      dom.contentEditable = "false";
      dom.setAttribute("aria-label", t("Bibliografia"));
      const view: ListView = {
        dom,
        getPos: () => (typeof getPos === "function" ? getPos() : undefined),
        render: () => {
          const ed = editor as Editor;
          if (ed.isDestroyed) return;
          const list = bibRefs(ed.state.doc);
          const sig = JSON.stringify([style, list.map((r) => [r.id, entryOf(r)])]);
          if (dom.dataset.sig === sig) return;
          dom.dataset.sig = sig;
          dom.classList.toggle("num", isNumeric(style));
          const title = document.createElement("div");
          title.className = "qbib-title";
          title.textContent = t("Bibliografia");
          if (!list.length) {
            const p = document.createElement("p");
            p.className = "qbib-empty";
            p.textContent = t("Encara no has citat cap font. Insereix una citació i la font sortirà aquí.");
            dom.replaceChildren(title, p);
          } else {
            const ol = document.createElement("ol");
            ol.className = "qbib-list";
            list.forEach((r, k) => {
              const li = document.createElement("li");
              li.className = "qbib-e";
              li.dataset.id = r.id;
              // El sagnat va en un bloc de dins: si l'entrada passa de full, el tall es posa abans d'aquest bloc.
              const inner = document.createElement("div");
              inner.className = "qbib-in";
              li.appendChild(inner);
              if (isNumeric(style)) {
                const n = document.createElement("span");
                n.className = "qbib-n";
                n.textContent = `[${k + 1}]`;
                inner.appendChild(n);
              }
              const body = document.createElement("span");
              body.className = "qbib-b";
              for (const seg of entryOf(r)) {
                const e = document.createElement(seg.i ? "i" : "span");
                e.textContent = seg.t;
                body.appendChild(e);
              }
              inner.appendChild(body);
              ol.appendChild(li);
            });
            dom.replaceChildren(title, ol);
          }
          applyCuts(view);
        },
      };
      const unregister = registerList(view);
      view.render();
      return {
        dom,
        update: (n) => n.type.name === "bibliography",
        ignoreMutation: () => true,
        destroy: () => {
          unregister();
        },
      };
    };
  },

  onUpdate() {
    renderLists();
  },

  markdownTokenizer: {
    name: "bibliography",
    level: "block",
    start: (src: string) => src.search(/^ {0,3}::: ?(bibliography|bibliografia)\b/m),
    tokenize: (src: string) => {
      const m = /^ {0,3}::: ?(?:bibliography|bibliografia)\b[^\n]*\n(?:[\s\S]*?\n)?? {0,3}:::[ \t]*(?:\n+|$)/.exec(src);
      if (!m) return undefined;
      return { type: "bibliography", raw: m[0] } as never;
    },
  },
  parseMarkdown: () => ({ type: "bibliography" }),
  renderMarkdown: () => {
    const list = mdDoc ? bibRefs(mdDoc) : [];
    if (!list.length) return "::: bibliography\n:::";
    const lines = list.map((r, k) => (isNumeric(style) ? `${k + 1}. ${entryMarkdown(r, style)}` : `- ${entryMarkdown(r, style, suffixes.get(r.id) ?? "")}`));
    return `::: bibliography\n${lines.join("\n")}\n:::`;
  },
});

/** Text de cada cita del document, per ordre (per a l'exportació a Word). */
export function citeTexts(doc: PMNode): string[] {
  const num = numbering(doc);
  const out: string[] = [];
  doc.descendants((n) => {
    if (n.type.name === "citation") out.push(citeLabel(citeItemsOf(n), byId, style, num, suffixes).text);
  });
  return out;
}
export const citeStyleNow = () => style;
