// Notes al peu, en sintaxi Markdown estàndard (la que fan servir Obsidian, GitHub i Pandoc):
//   El text amb una nota[^1] i una altra[^2].
//
//   [^1]: El text de la primera nota.
//   [^2]: I el de la segona.
//
// A l'editor, cada crida és un node en línia que porta el text de la seva nota. Els números es
// calculen sols per ordre d'aparició (una decoració), i en desar es renumeren 1, 2, 3… i les
// definicions s'escriuen totes al final del document.
import { Extension, Node, type Editor, type MarkdownToken } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { withTocDoc } from "./toc";
import { withBibDoc } from "./citation";
import { t } from "../i18n";

/* ---------- Markdown: definicions fora del flux ---------- */

let defs = new Map<string, string>();
let collected: string[] | null = null;

const DEF_LINE = /^ {0,3}\[\^([^\]\s]+)\]:[ \t]?(.*)$/;

/**
 * Treu les definicions `[^x]: …` del text (amb les línies sagnades que les continuen) i les guarda
 * perquè cada crida `[^x]` del document s'emporti el seu text en llegir-lo.
 */
export function prepareFootnotes(md: string): string {
  defs = new Map();
  const lines = md.split("\n");
  const out: string[] = [];
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^ {0,3}(```|~~~)/.test(l)) fence = !fence;
    const m = !fence && DEF_LINE.exec(l);
    if (!m) {
      out.push(l);
      continue;
    }
    const parts = [m[2]];
    while (i + 1 < lines.length && /^( {4}|\t)\S/.test(lines[i + 1])) parts.push(lines[++i].trim());
    defs.set(m[1], parts.join(" ").trim());
  }
  return out.join("\n").replace(/\n{3,}$/, "\n");
}

/** El Markdown del document amb les notes renumerades i les definicions al final. */
export function docMarkdown(editor: Editor): string {
  collected = [];
  try {
    // El paràgraf buit que l'editor deixa al final (després d'un índex, una bibliografia, una taula…) es desa com «&nbsp;»: fora.
    const body = withTocDoc(editor.state.doc, () => withBibDoc(editor.state.doc, () => editor.getMarkdown()))
      .replace(/(?:\s*(?:&nbsp;|\u00a0)\s*)+$/, "")
      .replace(/\s+$/, "");
    if (!collected.length) return body;
    const notes = collected.map((t, i) => `[^${i + 1}]: ${t.replace(/\s*\n\s*/g, " ").trim()}`).join("\n");
    return `${body}\n\n${notes}`;
  } finally {
    collected = null;
  }
}

/** Les notes del document, per ordre: posició de la crida i text. */
export function footnotesOf(doc: PMNode): { pos: number; text: string }[] {
  const out: { pos: number; text: string }[] = [];
  doc.descendants((n, pos) => {
    if (n.type.name === "footnote") out.push({ pos, text: String(n.attrs.text ?? "") });
    return n.isBlock || n.type.name === "doc";
  });
  return out;
}

/* ---------- Numeració automàtica ---------- */

const numKey = new PluginKey<DecorationSet>("footnoteNumbers");
function numbers(doc: PMNode) {
  const decos: Decoration[] = [];
  let n = 0;
  doc.descendants((node, pos) => {
    if (node.type.name === "footnote") decos.push(Decoration.node(pos, pos + node.nodeSize, { "data-n": String(++n) }));
  });
  return DecorationSet.create(doc, decos);
}

/* ---------- Node ---------- */

export const Footnote = Node.create({
  name: "footnote",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return { text: { default: "" } };
  },

  parseHTML() {
    return [{ tag: "sup[data-fn]", getAttrs: (el) => ({ text: (el as HTMLElement).dataset.text ?? "" }) }];
  },

  renderHTML({ node }) {
    return ["sup", { class: "fnref", "data-fn": "", "data-text": node.attrs.text, title: node.attrs.text || t("Nota buida") }];
  },

  renderText: () => "",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: numKey,
        state: {
          init: (_c, s) => numbers(s.doc),
          apply: (tr, old) => (tr.docChanged ? numbers(tr.doc) : old),
        },
        props: { decorations: (s) => numKey.getState(s) },
      }),
    ];
  },

  markdownTokenizer: {
    name: "footnote",
    level: "inline",
    start: (src: string) => src.indexOf("[^"),
    tokenize: (src: string) => {
      const m = /^\[\^([^\]\s]+)\](?!:)/.exec(src);
      if (!m) return undefined;
      return { type: "footnote", raw: m[0], label: m[1] } as never;
    },
  },
  parseMarkdown: (token: MarkdownToken) => {
    const label = (token as MarkdownToken & { label: string }).label;
    return { type: "footnote", attrs: { text: defs.get(label) ?? "" } };
  },
  renderMarkdown: (node: { attrs?: { text?: string } }) => {
    // Fora de docMarkdown (sense col·lector) es conserva almenys la crida.
    if (!collected) return "[^nota]";
    collected.push(node.attrs?.text ?? "");
    return `[^${collected.length}]`;
  },
});

/** Insereix una nota on hi ha el cursor i avisa la interfície perquè s'obri per escriure-la. */
export function insertFootnote(editor: Editor) {
  const at = editor.state.selection.to;
  const ok = editor.chain().focus().setTextSelection(at).insertContent({ type: "footnote", attrs: { text: "" } }).run();
  if (ok) window.dispatchEvent(new CustomEvent("inkfold:edit-footnote", { detail: { pos: at } }));
  return ok;
}

export const FootnoteKeys = Extension.create({
  name: "footnoteKeys",
  addKeyboardShortcuts() {
    return { "Mod-Alt-f": () => insertFootnote(this.editor) };
  },
});
