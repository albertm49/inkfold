// Salt de pàgina manual. Al fitxer és una línia `---pagebreak---`, llegible en qualsevol editor.
// A la vista Flux es veu com una línia amb el rètol; a la vista de pàgina el substitueix
// la marca del final del full, amb un botó per treure'l.
import { Node, type MarkdownToken } from "@tiptap/core";
import { t } from "../i18n";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    pageBreak: { setPageBreak: () => ReturnType };
  }
}

export const PAGEBREAK_MD = "---pagebreak---";

export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  parseHTML() {
    return [{ tag: "div[data-pagebreak]" }];
  },
  renderHTML() {
    return ["div", { "data-pagebreak": "", class: "pbreak", contenteditable: "false" }, ["span", {}, t("Salt de pàgina")]];
  },

  addCommands() {
    return {
      setPageBreak:
        () =>
        ({ chain }) =>
          chain().insertContent([{ type: "pageBreak" }, { type: "paragraph" }]).run(),
    };
  },

  addKeyboardShortcuts() {
    return { "Mod-Enter": () => this.editor.commands.setPageBreak() };
  },

  markdownTokenizer: {
    name: "pageBreak",
    level: "block",
    start: (src: string) => {
      const i = src.indexOf(PAGEBREAK_MD);
      return i;
    },
    tokenize: (src: string) => {
      const m = /^ {0,3}---pagebreak---[ \t]*(?:\n+|$)/.exec(src);
      if (!m) return undefined;
      return { type: "pageBreak", raw: m[0] } as never;
    },
  },
  parseMarkdown: (_token: MarkdownToken) => ({ type: "pageBreak" }),
  renderMarkdown: () => PAGEBREAK_MD,
});
