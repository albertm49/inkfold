// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { Comment, commentsOf, removeComment, setCommentText } from "../../editor/comment";
import { docMarkdown, Footnote, prepareFootnotes } from "../../editor/footnote";

const mk = (md: string) => {
  const e = new Editor({ extensions: [StarterKit, Footnote, Comment, Markdown] });
  e.commands.setContent(prepareFootnotes(md), { contentType: "markdown" });
  return e;
};

describe("Comentaris (CriticMarkup)", () => {
  it("es llegeixen i es desen igual, amb format a dins", () => {
    const md = "Aquest {==paràgraf és **massa** llarg==}{>>Partir-lo en dos?<<} i continua.";
    const e = mk(md);
    expect(commentsOf(e.state.doc)).toMatchObject([{ text: "Partir-lo en dos?", quote: "paràgraf és massa llarg" }]);
    const out = docMarkdown(e).trim();
    expect(out).toBe(md);
    e.destroy();
  });
  it("es poden editar i treure", () => {
    const e = mk("Un {==tros==}{>>vell<<} i un {==altre==}{>>segon<<}.");
    const [a, b] = commentsOf(e.state.doc);
    setCommentText(e, a.id, "nou\namb salt <<} perillós");
    removeComment(e, b.id);
    const out = docMarkdown(e).trim();
    expect(out).toBe("Un {==tros==}{>>nou amb salt << } perillós<<} i un altre.");
    e.destroy();
  });
});
