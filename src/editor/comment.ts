// Comentaris sobre un tros de text, en sintaxi CriticMarkup (llegible a qualsevol editor i que
// Obsidian mostra amb un connector):
//   Aquest {==paràgraf és massa llarg==}{>>Partir-lo en dos?<<} i continua.
// A l'editor és una marca amb el text del comentari i un identificador (que no es desa). No surt
// mai al PDF ni a l'HTML; a Word, com un comentari de Word.
import { Mark, type Editor, type MarkdownToken } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { t } from "../i18n";

export const newCommentId = () => "c" + Math.random().toString(36).slice(2, 9);

/** Un `<<}` dins del comentari el tancaria abans d'hora; els salts de línia no hi caben. */
const escText = (t: string) => t.replace(/\s*\n\s*/g, " ").replace(/<<\}/g, "<< }").trim();

export type CommentInfo = { id: string; text: string; from: number; to: number; quote: string };

/** Els comentaris del document, en ordre, amb el tros de text que comenten. */
export function commentsOf(doc: PMNode): CommentInfo[] {
  const map = new Map<string, CommentInfo>();
  doc.descendants((n, pos) => {
    if (!n.isText) return;
    for (const m of n.marks) {
      if (m.type.name !== "comment") continue;
      const id = String(m.attrs.id);
      const cur = map.get(id);
      if (cur) {
        cur.to = pos + n.nodeSize;
        cur.quote += n.text ?? "";
      } else map.set(id, { id, text: String(m.attrs.text ?? ""), from: pos, to: pos + n.nodeSize, quote: n.text ?? "" });
    }
  });
  return [...map.values()];
}

/** Canvia el text d'un comentari (a tots els trossos que té). */
export function setCommentText(editor: Editor, id: string, text: string) {
  const c = commentsOf(editor.state.doc).find((x) => x.id === id);
  if (!c) return false;
  const type = editor.schema.marks.comment;
  const tr = editor.state.tr.removeMark(c.from, c.to, type).addMark(c.from, c.to, type.create({ id, text }));
  editor.view.dispatch(tr);
  return true;
}

/** Treu un comentari (el text comentat es queda). */
export function removeComment(editor: Editor, id: string) {
  const c = commentsOf(editor.state.doc).find((x) => x.id === id);
  if (!c) return false;
  const tr = editor.state.tr;
  editor.state.doc.nodesBetween(c.from, c.to, (n, pos) => {
    if (!n.isText) return;
    for (const m of n.marks) if (m.type.name === "comment" && m.attrs.id === id) tr.removeMark(pos, pos + n.nodeSize, m);
  });
  editor.view.dispatch(tr);
  return true;
}

/** El comentari que hi ha en una posició, si n'hi ha. */
export function commentAt(doc: PMNode, pos: number): string | null {
  const $p = doc.resolve(pos);
  const marks = [...($p.nodeAfter?.marks ?? []), ...($p.nodeBefore?.marks ?? [])];
  const m = marks.find((x) => x.type.name === "comment");
  return m ? String(m.attrs.id) : null;
}

type CommentToken = MarkdownToken & { text: string; tokens: MarkdownToken[] };

export const Comment = Mark.create({
  name: "comment",
  inclusive: false,
  excludes: "",
  // Per fora del format (negreta, color): el comentari embolcalla el text sencer.
  priority: 1200,

  addAttributes() {
    return { id: { default: null }, text: { default: "" } };
  },

  addKeyboardShortcuts() {
    return {
      "Mod-Alt-m": () => {
        if (this.editor.state.selection.empty) return false;
        const id = newCommentId();
        this.editor.chain().focus().setMark("comment", { id, text: "" }).run();
        requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("inkfold:open-comment", { detail: { id, isNew: true } })));
        return true;
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-comment]", getAttrs: (el) => ({ id: newCommentId(), text: (el as HTMLElement).dataset.comment ?? "" }) }];
  },
  renderHTML({ mark }) {
    return ["span", { class: "qcomment", "data-comment": mark.attrs.text, "data-cid": mark.attrs.id, title: mark.attrs.text || t("Comentari buit") }, 0];
  },

  markdownTokenizer: {
    name: "comment",
    level: "inline",
    start: (src: string) => src.indexOf("{=="),
    tokenize: (src: string, _t: MarkdownToken[], lexer: { inlineTokens: (s: string) => MarkdownToken[] }) => {
      const m = /^\{==([\s\S]+?)==\}\{>>([\s\S]*?)<<\}/.exec(src);
      if (!m) return undefined;
      return { type: "comment", raw: m[0], text: m[2].trim(), tokens: lexer.inlineTokens(m[1]) } as never;
    },
  },
  parseMarkdown: (token, h) => h.applyMark("comment", h.parseInline((token as CommentToken).tokens || []), { id: newCommentId(), text: (token as CommentToken).text }),
  renderMarkdown: (node, h) => `{==${h.renderChildren(node)}==}{>>${escText(String(node.attrs?.text ?? ""))}<<}`,
});
