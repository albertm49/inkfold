// @vitest-environment happy-dom
// Anada i tornada amb Word: els comentaris i els canvis suggerits que exportem es tornen a llegir igual.
import { Editor } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { buildDocx } from "../docx";
import { docxToMarkdown, revisionsToMarkdown } from "../docxImport";
import { readPage } from "../page";
import { Comment } from "../../editor/comment";
import { Deletion, Insertion, resolveAll, revisionsOf } from "../../editor/revision";

const mk = (md: string) => {
  const e = new Editor({ extensions: [StarterKit, Comment, Insertion, Deletion, Markdown] });
  e.commands.setContent(md, { contentType: "markdown" });
  return e;
};

describe("Comentaris i canvis de Word", () => {
  it("els canvis es llegeixen, es desen i s'accepten o es rebutgen", () => {
    const e = mk("El {++nou++} text {--vell--} queda {==aquí==}{>>Revisa-ho<<}.");
    expect(revisionsOf(e.state.doc).map((r) => `${r.kind}:${r.text}`)).toEqual(["insertion:nou", "deletion:vell"]);
    expect(e.getMarkdown()).toBe("El {++nou++} text {--vell--} queda {==aquí==}{>>Revisa-ho<<}.");
    resolveAll(e, true);
    expect(e.getMarkdown()).toBe("El nou text queda {==aquí==}{>>Revisa-ho<<}.");
    e.destroy();
    const r = mk("Un {++afegit++} i un {--tret--}.");
    resolveAll(r, false);
    expect(r.getMarkdown()).toBe("Un i un tret.");
    r.destroy();
  });
  it("les marques de pas es tornen CriticMarkup", () => {
    const md = "Hola " + "7món bonic7 i nouvell.";
    expect(revisionsToMarkdown(md, new Map([["7", "Laia: Canvia-ho"]]))).toBe("Hola {==món bonic==}{>>Laia: Canvia-ho<<} i {++nou++}{--vell--}.");
  });
  it("un Word exportat amb comentaris i canvis es torna a importar igual", async () => {
    const e = mk("Primer paràgraf amb {==un tros==}{>>Comentari del tutor<<} i {++text nou++} i {--text vell--} al final.");
    const b64 = await buildDocx({ doc: e.state.doc, cfg: readPage({}), title: "Revisió", headers: false, pageOf: null, resolve: async () => "" });
    e.destroy();
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const r = await docxToMarkdown(bytes.buffer.slice(0) as ArrayBuffer);
    expect(r.markdown).toContain("{==un tros==}{>>Comentari del tutor<<}");
    expect(r.markdown).toContain("{++text nou++}");
    expect(r.markdown).toContain("{--text vell--}");
  });
});
