// Enllaç intern [[Nom del document]] o [[Nom|text visible]], compatible amb Obsidian.
// Un clic hi porta (o crea el document si encara no existeix); els que no apunten enlloc es veuen
// amb una ratlla discontínua. Escrivint «[[» surt una llista de documents (ho fa l'editor) i, si
// s'escriu sencer a mà, en tancar «]]» es converteix en enllaç.
import { InputRule, Node, mergeAttributes, type Editor, type MarkdownToken } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { t } from "../i18n";

type Resolver = (target: string) => string | null;
let resolver: Resolver | null = null;
const key = new PluginKey("wikiLinkState");

/** L'editor hi passa com es resol un enllaç (amb l'índex de la biblioteca) i es tornen a pintar. */
export function setLinkResolver(editor: Editor | null, fn: Resolver | null) {
  resolver = fn;
  if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(key, true).setMeta("addToHistory", false));
}

function decos(doc: import("@tiptap/pm/model").Node) {
  if (!resolver) return DecorationSet.empty;
  const out: Decoration[] = [];
  doc.descendants((n, pos) => {
    if (n.type.name !== "wikiLink") return;
    const to = resolver!(String(n.attrs.target));
    out.push(Decoration.node(pos, pos + n.nodeSize, to ? { title: t("Obre «{name}»", { name: n.attrs.target }) } : { class: "missing", title: t("«{name}» encara no existeix. Fes-hi clic per crear-lo.", { name: n.attrs.target }) }));
  });
  return DecorationSet.create(doc, out);
}

export const WikiLink = Node.create({
  name: "wikiLink",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      target: { default: "" },
      label: { default: null },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-wikilink]", getAttrs: (el) => ({ target: (el as HTMLElement).dataset.wikilink, label: (el as HTMLElement).dataset.label || null }) }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, { "data-wikilink": node.attrs.target, "data-label": node.attrs.label ?? undefined, class: "wikilink", title: node.attrs.target }),
      node.attrs.label || node.attrs.target,
    ];
  },

  renderText({ node }) {
    return node.attrs.label || node.attrs.target;
  },

  addInputRules() {
    return [
      new InputRule({
        find: /\[\[([^[\]\n|]+)(?:\|([^[\]\n]+))?\]\]$/,
        handler: ({ state, range, match }) => {
          const target = match[1].trim();
          if (!target) return null;
          state.tr.replaceWith(range.from, range.to, this.type.create({ target, label: match[2]?.trim() || null }));
        },
      }),
    ];
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key,
        state: {
          init: (_c, st) => decos(st.doc),
          apply: (tr, old) => (tr.docChanged || tr.getMeta(key) ? decos(tr.doc) : old),
        },
        props: {
          decorations: (st) => key.getState(st) as DecorationSet,
          handleClickOn: (_view, _pos, node, _np, e) => {
            if (node.type.name !== "wikiLink" || e.button !== 0) return false;
            window.dispatchEvent(new CustomEvent("inkfold:follow-link", { detail: { target: String(node.attrs.target) } }));
            return true;
          },
        },
      }),
    ];
  },

  markdownTokenizer: {
    name: "wikiLink",
    level: "inline",
    start: (src: string) => src.indexOf("[["),
    tokenize: (src: string) => {
      const m = /^\[\[([^[\]\n|]+)(?:\|([^[\]\n]+))?\]\]/.exec(src);
      if (!m) return undefined;
      return { type: "wikiLink", raw: m[0], target: m[1].trim(), label: m[2]?.trim() || null } as never;
    },
  },

  parseMarkdown: (token: MarkdownToken) => {
    const t = token as MarkdownToken & { target?: string; label?: string | null };
    return { type: "wikiLink", attrs: { target: t.target ?? "", label: t.label ?? null } };
  },

  renderMarkdown: (node: { attrs?: { target?: string; label?: string | null } }) =>
    node.attrs?.label ? `[[${node.attrs.target}|${node.attrs.label}]]` : `[[${node.attrs?.target ?? ""}]]`,
});
