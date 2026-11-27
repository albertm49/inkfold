// Enllaç intern [[Nom del document]] o [[Nom|text visible]], compatible amb Obsidian.
// A la Fase 1 es mostra i es desa intacte; a la Fase 3 servirà per navegar, backlinks i graf.
import { Node, mergeAttributes, type MarkdownToken } from "@tiptap/core";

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
