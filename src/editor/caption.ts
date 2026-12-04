// Peus de figura i de taula numerats, referències creuades i llistes de figures i de taules.
// Al fitxer (llegible i semblant a pandoc-crossref):
//   ::: caption fig=arquitectura
//   Arquitectura del sistema
//   :::
// i, al text, «com mostra @fig:arquitectura» es veu com «la figura 2» i es renumera sol.
//   ::: figures        (llista de figures, amb la pàgina de cadascuna)
//   ::: tables         (llista de taules)
import { Node, mergeAttributes, type Editor, type JSONContent, type MarkdownToken } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { t } from "../i18n";
import { applyCuts, registerList, renderLists, type ListView } from "./listblock";
import { tocPageOf } from "./toc";

export type CapKind = "fig" | "tbl" | "eq";
/** Llegeix el tipus d'una referència (fig, tbl o eq; qualsevol altra cosa és figura). */
export const asKind = (k: unknown): CapKind => (k === "tbl" ? "tbl" : k === "eq" ? "eq" : "fig");
export type CapEntry = { kind: CapKind; label: string; text: string; num: number; pos: number; index: number };

export const capWord = (k: CapKind) => (k === "fig" ? t("Figura") : k === "eq" ? t("Equació") : t("Taula"));
/** Com es diu dins d'una frase («la figura 3»). */
export const capRef = (k: CapKind, n: number | null) => (k === "eq" ? `${t("equació")} (${n ?? "??"})` : `${k === "fig" ? t("figura") : t("taula")} ${n ?? "??"}`);

const cleanLabel = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

/** Una etiqueta a partir del text del peu («Arquitectura del sistema» → «arquitectura-del-sistema»). */
export function labelFrom(text: string, taken: Set<string>) {
  const base = cleanLabel(text.split(/\s+/).slice(0, 4).join("-")) || "f";
  let l = base;
  for (let i = 2; taken.has(l); i++) l = `${base}-${i}`;
  return l;
}

/** Tots els peus, numerats per tipus en l'ordre del document. `index`: el bloc de primer nivell on és. */
export function captionEntries(doc: PMNode): CapEntry[] {
  const out: CapEntry[] = [];
  const n = { fig: 0, tbl: 0, eq: 0 };
  doc.forEach((top, topPos, index) => {
    const visit = (node: PMNode, pos: number) => {
      if (node.type.name === "caption") {
        const kind: CapKind = node.attrs.kind === "tbl" ? "tbl" : "fig";
        out.push({ kind, label: String(node.attrs.label || ""), text: node.textContent.trim(), num: ++n[kind], pos, index });
      } else if (node.type.name === "mathBlock" && node.attrs.label) {
        // Les equacions destacades amb etiqueta es numeren igual: (1), (2)…
        out.push({ kind: "eq", label: String(node.attrs.label), text: String(node.attrs.latex || ""), num: ++n.eq, pos, index });
      }
    };
    visit(top, topPos);
    top.descendants((c, p) => visit(c, topPos + 1 + p));
  });
  return out;
}

export function captionNumbers(doc: PMNode) {
  const m = new Map<string, CapEntry>();
  for (const e of captionEntries(doc)) if (e.label) m.set(`${e.kind}:${e.label}`, e);
  return m;
}

/* ---------- Peu ---------- */

const numKey = new PluginKey<DecorationSet>("captionNumbers");

function numberDecos(doc: PMNode) {
  const decos: Decoration[] = [];
  for (const e of captionEntries(doc)) {
    if (e.kind === "eq") continue;
    decos.push(
      Decoration.widget(
        e.pos + 1,
        () => {
          const s = document.createElement("span");
          s.className = "qcap-n";
          s.contentEditable = "false";
          s.textContent = `${capWord(e.kind)} ${e.num}. `;
          return s;
        },
        { side: -1, key: `${e.kind}${e.num}`, ignoreSelection: true },
      ),
    );
  }
  return DecorationSet.create(doc, decos);
}

/** Posa el text de les referències («figura 3») segons la numeració actual. */
function fillRefs(view: EditorView) {
  const nums = captionNumbers(view.state.doc);
  view.dom.querySelectorAll<HTMLElement>("span[data-xref]").forEach((el) => {
    const [k, l] = (el.dataset.xref || "").split(":");
    const e = nums.get(`${k}:${l}`);
    const txt = capRef(asKind(k), e?.num ?? null);
    if (el.textContent !== txt) el.textContent = txt;
    el.classList.toggle("missing", !e);
    el.title = e ? `${capWord(e.kind)} ${e.num}. ${e.text}` : t("No hi ha cap peu amb l'etiqueta «{l}»", { l: l ?? "" });
  });
}

export const Caption = Node.create({
  name: "caption",
  group: "block",
  content: "inline*",
  defining: true,

  addAttributes() {
    return {
      kind: { default: "fig", parseHTML: (el) => ((el as HTMLElement).dataset.kind === "tbl" ? "tbl" : "fig") },
      label: { default: "", parseHTML: (el) => cleanLabel((el as HTMLElement).dataset.label) },
    };
  },
  parseHTML() {
    return [{ tag: "p[data-caption]" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ["p", mergeAttributes(HTMLAttributes, { "data-caption": "", "data-kind": node.attrs.kind, "data-label": node.attrs.label, class: "qcap" }), 0];
  },

  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: numKey,
        state: {
          init: (_c, s) => numberDecos(s.doc),
          apply: (tr, old) => (tr.docChanged ? numberDecos(tr.doc) : old),
        },
        props: { decorations: (s) => numKey.getState(s) },
        view: (v) => {
          fillRefs(v);
          return { update: (view) => fillRefs(view) };
        },
      }),
    ];
  },

  onUpdate() {
    renderLists();
  },

  markdownTokenizer: {
    name: "caption",
    level: "block",
    start: (src: string) => src.search(/^ {0,3}::: ?caption\b/m),
    tokenize: (src: string, _t: MarkdownToken[], lexer: { inlineTokens: (s: string) => MarkdownToken[] }) => {
      const m = /^ {0,3}::: ?caption\b([^\n]*)\n([\s\S]*?)\n {0,3}:::[ \t]*(?:\n+|$)/.exec(src);
      if (!m) return undefined;
      const a = /\b(fig|tbl)(?:=([\w-]*))?/.exec(m[1]);
      return { type: "caption", raw: m[0], kind: a?.[1] ?? "fig", label: cleanLabel(a?.[2]), tokens: lexer.inlineTokens(m[2].replace(/\n/g, " ")) } as never;
    },
  },
  parseMarkdown: (token: MarkdownToken, h) => {
    const tk = token as MarkdownToken & { kind: string; label: string; tokens: MarkdownToken[] };
    return { type: "caption", attrs: { kind: tk.kind === "tbl" ? "tbl" : "fig", label: tk.label }, content: h.parseInline(tk.tokens || []) };
  },
  renderMarkdown: (node, h) => {
    const a = node.attrs as { kind?: string; label?: string };
    const kind = a.kind === "tbl" ? "tbl" : "fig";
    return `::: caption ${kind}${a.label ? `=${a.label}` : ""}\n${h.renderChildren((node.content ?? []) as JSONContent[]).replace(/\n/g, " ").trim()}\n:::`;
  },
});

/* ---------- Referència creuada ---------- */

export const CrossRef = Node.create({
  name: "xref",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return { kind: { default: "fig" }, label: { default: "" } };
  },
  parseHTML() {
    return [{ tag: "span[data-xref]", getAttrs: (el) => {
      const [k, l] = ((el as HTMLElement).dataset.xref || "").split(":");
      return { kind: asKind(k), label: cleanLabel(l) };
    } }];
  },
  renderHTML({ node }) {
    return ["span", { "data-xref": `${node.attrs.kind}:${node.attrs.label}`, class: "qxref" }, capRef(node.attrs.kind, null)];
  },
  renderText: ({ node }) => `@${node.attrs.kind}:${node.attrs.label}`,

  markdownTokenizer: {
    name: "xref",
    level: "inline",
    start: (src: string) => src.search(/@(fig|tbl|eq):[\w-]/),
    tokenize: (src: string) => {
      const m = /^@(fig|tbl|eq):([A-Za-z0-9_-]*[A-Za-z0-9_])/.exec(src);
      if (!m) return undefined;
      return { type: "xref", raw: m[0], kind: m[1], label: m[2].toLowerCase() } as never;
    },
  },
  parseMarkdown: (token: MarkdownToken) => {
    const tk = token as MarkdownToken & { kind: string; label: string };
    return { type: "xref", attrs: { kind: asKind(tk.kind), label: tk.label } };
  },
  renderMarkdown: (node) => `@${asKind(node.attrs?.kind)}:${node.attrs?.label ?? ""}`,
});

/* ---------- Llistes de figures i de taules ---------- */

export const CaptionList = Node.create({
  name: "captionList",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return { kind: { default: "fig" } };
  },
  parseHTML() {
    return [{ tag: "nav[data-caplist]", getAttrs: (el) => ({ kind: (el as HTMLElement).dataset.caplist === "tbl" ? "tbl" : "fig" }) }];
  },
  renderHTML({ node }) {
    return ["nav", { "data-caplist": node.attrs.kind, class: "qtoc" }];
  },
  renderText: () => "",

  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement("nav");
      dom.className = "qtoc qcaplist";
      dom.contentEditable = "false";
      const kind: CapKind = node.attrs.kind === "tbl" ? "tbl" : "fig";
      const title = kind === "fig" ? t("Índex de figures") : t("Índex de taules");
      dom.setAttribute("aria-label", title);
      const view: ListView = {
        dom,
        getPos: () => (typeof getPos === "function" ? getPos() : undefined),
        render: () => {
          const ed = editor as Editor;
          if (ed.isDestroyed) return;
          const pageOf = tocPageOf();
          const list = captionEntries(ed.state.doc).filter((e) => e.kind === kind);
          const sig = JSON.stringify([pageOf ? list.map((e) => pageOf[e.index] ?? 0) : null, list.map((e) => [e.num, e.text])]);
          if (dom.dataset.sig === sig) return;
          dom.dataset.sig = sig;
          dom.classList.toggle("paged", !!pageOf);
          const head = document.createElement("div");
          head.className = "qtoc-title";
          head.textContent = title;
          const ol = document.createElement("ol");
          ol.className = "qtoc-list";
          for (const e of list) {
            const li = document.createElement("li");
            li.className = "qtoc-e l1";
            const a = document.createElement("a");
            a.className = "qtoc-a";
            const tx = document.createElement("span");
            tx.className = "qtoc-t";
            tx.textContent = `${capWord(kind)} ${e.num}. ${e.text}`;
            const dots = document.createElement("span");
            dots.className = "qtoc-dots";
            const p = document.createElement("span");
            p.className = "qtoc-p";
            if (pageOf) p.textContent = String((pageOf[e.index] ?? 0) + 1);
            a.append(tx, dots, p);
            a.addEventListener("mousedown", (ev) => ev.preventDefault());
            a.addEventListener("click", (ev) => {
              ev.preventDefault();
              const target = captionEntries(ed.state.doc).find((x) => x.kind === kind && x.num === e.num);
              if (target) ed.chain().focus().setTextSelection(target.pos + 1).scrollIntoView().run();
            });
            li.appendChild(a);
            ol.appendChild(li);
          }
          if (!list.length) {
            const empty = document.createElement("p");
            empty.className = "qtoc-empty";
            empty.textContent = kind === "fig" ? t("Encara no hi ha cap peu de figura. Afegeix-ne un des de la barra d'una imatge o amb el menú +.") : t("Encara no hi ha cap peu de taula. Afegeix-ne un amb el menú +.");
            dom.replaceChildren(head, empty);
          } else dom.replaceChildren(head, ol);
          applyCuts(view);
        },
      };
      const unregister = registerList(view);
      view.render();
      return {
        dom,
        update: (n) => {
          if (n.type.name !== "captionList" || n.attrs.kind !== kind) return false;
          view.render();
          return true;
        },
        ignoreMutation: () => true,
        stopEvent: (e) => (e.type === "mousedown" || e.type === "click") && !!(e.target as HTMLElement).closest?.(".qtoc-a"),
        destroy: () => unregister(),
      };
    };
  },

  markdownTokenizer: {
    name: "captionList",
    level: "block",
    start: (src: string) => src.search(/^ {0,3}::: ?(figures|tables)\b/m),
    tokenize: (src: string) => {
      const m = /^ {0,3}::: ?(figures|tables)\b[^\n]*\n(?:[\s\S]*?\n)?? {0,3}:::[ \t]*(?:\n+|$)/.exec(src);
      if (!m) return undefined;
      return { type: "captionList", raw: m[0], kind: m[1] === "tables" ? "tbl" : "fig" } as never;
    },
  },
  parseMarkdown: (token: MarkdownToken) => ({ type: "captionList", attrs: { kind: (token as MarkdownToken & { kind: string }).kind } }),
  renderMarkdown: (node) => `::: ${node.attrs?.kind === "tbl" ? "tables" : "figures"}\n:::`,
});

/** Afegeix un peu just després del bloc on és la posició (una imatge o una taula). Torna la posició del peu. */
export function insertCaptionAfter(editor: Editor, blockPos: number, kind: CapKind, text = "") {
  const doc = editor.state.doc;
  const $p = doc.resolve(Math.min(blockPos, doc.content.size));
  const depth = $p.depth >= 1 ? 1 : 0;
  const after = depth ? $p.after(1) : blockPos + (doc.nodeAt(blockPos)?.nodeSize ?? 0);
  const taken = new Set(captionEntries(doc).map((e) => e.label));
  const label = labelFrom(text || (kind === "fig" ? "figura" : "taula"), taken);
  const node = editor.schema.nodes.caption.create({ kind, label }, text ? editor.schema.text(text) : undefined);
  editor.chain().insertContentAt(after, node.toJSON()).setTextSelection(after + 1).focus().run();
  return after;
}
