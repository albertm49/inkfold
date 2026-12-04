// Índex automàtic: la llista dels títols del document amb el número de pàgina on cau cadascun.
// Al fitxer és un bloc llegible; la llista de dins es torna a escriure en desar (perquè Obsidian
// o GitHub també mostrin l'índex) i en llegir s'ignora, perquè surt sempre dels títols reals:
//   ::: toc
//   - Introducció
//     - Objectius
//   :::
// Els números de pàgina els posa la vista Pàgina després de paginar (`setTocPages`). A Flux no n'hi ha.
import { Node, type Editor, type MarkdownToken } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { t } from "../i18n";
import { applyCuts, registerList, renderLists, type ListView } from "./listblock";

export type TocEntry = { level: number; text: string; pos: number; index: number; /** Número que li posa «Numera els títols» (1., 1.1); buit als H1. */ num: string };

/** Títols de primer nivell del document (els mateixos que numera «Numera els títols»), fins a `levels`. */
export function tocEntries(doc: PMNode, levels = 3): TocEntry[] {
  const out: TocEntry[] = [];
  // Mateixa numeració que els comptadors CSS dels títols (els buits també compten).
  let h2 = 0;
  let h3 = 0;
  doc.forEach((n, pos, index) => {
    if (n.type.name !== "heading") return;
    const level = Number(n.attrs.level) || 1;
    if (level === 2) {
      h2++;
      h3 = 0;
    } else if (level === 3) h3++;
    const num = level === 2 ? `${h2}.` : level === 3 ? `${h2}.${h3}` : "";
    const text = n.textContent.trim();
    if (level <= levels && text) out.push({ level, text, pos, index, num });
  });
  return out;
}

const clampLevels = (v: unknown) => {
  const n = parseInt(String(v ?? ""), 10);
  return n >= 1 && n <= 3 ? n : 3;
};

/* ---------- Markdown ---------- */

let mdDoc: PMNode | null = null;

/** El Markdown de l'índex amb la llista actual dels títols. Fora de `withTocDoc`, només el bloc buit. */
export function tocToMarkdown(levels: number) {
  const head = levels === 3 ? "::: toc" : `::: toc levels=${levels}`;
  const list = mdDoc ? tocEntries(mdDoc, levels) : [];
  if (!list.length) return `${head}\n:::`;
  const min = Math.min(...list.map((e) => e.level));
  // Una línia que fos només `:::` tancaria el bloc: els títols van sempre darrere de «- ».
  const lines = list.map((e) => `${"  ".repeat(e.level - min)}- ${e.text.replace(/\s+/g, " ")}`);
  return `${head}\n${lines.join("\n")}\n:::`;
}

/** Fa que els índexs que es desin dins de `fn` portin la llista dels títols de `doc`. */
export function withTocDoc<T>(doc: PMNode, fn: () => T): T {
  mdDoc = doc;
  try {
    return fn();
  } finally {
    mdDoc = null;
  }
}

/* ---------- Números de pàgina ---------- */

/** Full (0, 1, 2…) on comença cada bloc de primer nivell, o null a la vista Flux. */
let pageOf: number[] | null = null;
let pagesSig = "";

/** El full de cada bloc de primer nivell (o null a la vista Flux): també el fan servir les llistes de figures. */
export const tocPageOf = () => pageOf;

/** La vista Pàgina hi passa el full de cada bloc després de paginar; la vista Flux, null. */
export function setTocPages(pages: number[] | null) {
  const sig = pages ? pages.join(",") : "";
  if (sig === pagesSig) return;
  pagesSig = sig;
  pageOf = pages ? [...pages] : null;
  renderLists();
}

/* ---------- Node ---------- */

export const Toc = Node.create({
  name: "toc",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return { levels: { default: 3 } };
  },

  parseHTML() {
    return [{ tag: "nav[data-toc]", getAttrs: (el) => ({ levels: clampLevels((el as HTMLElement).dataset.levels) }) }];
  },
  renderHTML({ node }) {
    return ["nav", { "data-toc": "", "data-levels": String(node.attrs.levels), class: "qtoc" }];
  },
  renderText: () => "",

  addNodeView() {
    return ({ node, editor, getPos }) => {
      let cur: PMNode = node;
      const dom = document.createElement("nav");
      dom.className = "qtoc";
      dom.dataset.toc = "";
      dom.contentEditable = "false";
      dom.setAttribute("aria-label", t("Índex"));
      const view: ListView = {
        dom,
        getPos: () => (typeof getPos === "function" ? getPos() : undefined),
        render: () => {
          const ed = editor as Editor;
          if (ed.isDestroyed) return;
          const levels = clampLevels(cur.attrs.levels);
          dom.dataset.levels = String(levels);
          const list = tocEntries(ed.state.doc, levels);
          const sig = JSON.stringify([levels, pageOf ? list.map((e) => pageOf![e.index] ?? 0) : null, list.map((e) => [e.level, e.text, e.index, e.num])]);
          if (dom.dataset.sig === sig) return;
          dom.dataset.sig = sig;
          dom.classList.toggle("paged", !!pageOf);
          const title = document.createElement("div");
          title.className = "qtoc-title";
          title.textContent = t("Índex");
          // Quins nivells de títol hi surten (no ocupa lloc: va a la dreta, i només es veu en passar-hi el ratolí).
          const ctl = document.createElement("span");
          ctl.className = "qtoc-ctl";
          ctl.setAttribute("role", "group");
          ctl.setAttribute("aria-label", t("Nivells de títol de l'índex"));
          const lab = document.createElement("span");
          lab.textContent = t("Nivells");
          ctl.appendChild(lab);
          for (const n of [1, 2, 3]) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.textContent = n === 1 ? "1" : `1–${n}`;
            btn.title = n === 1 ? t("Només els títols de nivell 1") : t("Títols de nivell 1 a {n}", { n });
            btn.setAttribute("aria-pressed", String(levels === n));
            if (levels === n) btn.className = "on";
            btn.addEventListener("mousedown", (ev) => ev.preventDefault());
            btn.addEventListener("click", (ev) => {
              ev.preventDefault();
              const pos = view.getPos();
              if (pos == null || cur.attrs.levels === n) return;
              ed.view.dispatch(ed.state.tr.setNodeMarkup(pos, undefined, { ...cur.attrs, levels: n }));
            });
            ctl.appendChild(btn);
          }
          title.appendChild(ctl);
          const ol = document.createElement("ol");
          ol.className = "qtoc-list";
          for (const e of list) {
            const li = document.createElement("li");
            li.className = `qtoc-e l${e.level}`;
            li.dataset.l = String(e.level);
            li.dataset.k = String(e.index);
            const a = document.createElement("a");
            a.className = "qtoc-a";
            a.href = `#sec-${e.index}`;
            const tx = document.createElement("span");
            tx.className = "qtoc-t";
            tx.textContent = e.text;
            if (e.num) tx.dataset.num = e.num;
            const dots = document.createElement("span");
            dots.className = "qtoc-dots";
            dots.setAttribute("aria-hidden", "true");
            const p = document.createElement("span");
            p.className = "qtoc-p";
            if (pageOf) p.textContent = String((pageOf[e.index] ?? 0) + 1);
            a.append(tx, dots, p);
            a.title = pageOf ? t("Ves a «{title}» (pàgina {p})", { title: e.text, p: p.textContent ?? "" }) : t("Ves a «{title}»", { title: e.text });
            // Un clic porta al títol, sense seleccionar l'índex.
            a.addEventListener("mousedown", (ev) => ev.preventDefault());
            a.addEventListener("click", (ev) => {
              ev.preventDefault();
              const target = tocEntries(ed.state.doc, 3).find((x) => x.index === e.index);
              if (!target) return;
              ed.chain().focus().setTextSelection(target.pos + 1).scrollIntoView().run();
              const h = ed.view.nodeDOM(target.pos) as HTMLElement | null;
              h?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
            });
            li.appendChild(a);
            ol.appendChild(li);
          }
          if (!list.length) {
            const empty = document.createElement("p");
            empty.className = "qtoc-empty";
            empty.textContent = t("Encara no hi ha cap títol. Els títols que escriguis sortiran aquí, amb la pàgina on comencen.");
            dom.replaceChildren(title, empty);
          } else dom.replaceChildren(title, ol);
          applyCuts(view);
        },
      };
      const unregister = registerList(view);
      view.render();
      return {
        dom,
        update: (n) => {
          if (n.type !== cur.type) return false;
          cur = n;
          view.render();
          return true;
        },
        ignoreMutation: () => true,
        // Els clics als títols de l'índex són seus; un clic a la resta selecciona el bloc.
        stopEvent: (e) => (e.type === "mousedown" || e.type === "click") && !!(e.target as HTMLElement).closest?.(".qtoc-a, .qtoc-ctl"),
        destroy: () => {
          unregister();
        },
      };
    };
  },

  // Qualsevol canvi als títols refà la llista de tots els índexs.
  onUpdate() {
    renderLists();
  },

  markdownTokenizer: {
    name: "toc",
    level: "block",
    start: (src: string) => src.search(/^ {0,3}::: ?toc\b/m),
    tokenize: (src: string) => {
      const m = /^ {0,3}::: ?toc\b([^\n]*)\n(?:[\s\S]*?\n)?? {0,3}:::[ \t]*(?:\n+|$)/.exec(src);
      if (!m) return undefined;
      return { type: "toc", raw: m[0], attrsSrc: m[1] } as never;
    },
  },
  parseMarkdown: (token: MarkdownToken) => {
    const s = (token as MarkdownToken & { attrsSrc: string }).attrsSrc;
    return { type: "toc", attrs: { levels: clampLevels(/levels=(\d)/.exec(s)?.[1]) } };
  },
  renderMarkdown: (node: { attrs?: { levels?: number } }) => tocToMarkdown(clampLevels(node.attrs?.levels)),
});
