// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { Bibliography, Citation, setCiteData } from "../../editor/citation";
import { Footnote, prepareFootnotes } from "../../editor/footnote";
import { Toc } from "../../editor/toc";
import { readRefs } from "../cite";
import { buildDocx } from "../docx";
import { readPage } from "../page";
import { Caption, CaptionList, CrossRef } from "../../editor/caption";
import { TaskItem, TaskList } from "@tiptap/extension-list";

describe("Exportació a Word", () => {
  it("genera un .docx amb títols, notes, cites, índex i bibliografia", async () => {
    setCiteData(null, readRefs([{ id: "a2020", type: "book", author: ["Ferrer, Laia"], issued: 2020, title: "Llibre" }]), "apa");
    const e = new Editor({ extensions: [StarterKit.configure({ heading: { levels: [1, 2, 3] } }), Footnote, Citation, Bibliography, Toc, Markdown] });
    const md = "::: toc\n:::\n\n## Primer\n\nText **fort** amb nota[^1] i cita [@a2020, p. 4].\n\n- u\n- dos\n\n1. pas\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n---\n\n::: bibliography\n:::\n\n[^1]: La nota.";
    e.commands.setContent(prepareFootnotes(md), { contentType: "markdown" });
    const b64 = await buildDocx({ doc: e.state.doc, cfg: readPage({ tpl: "Informe" }), title: "Prova", headers: true, pageOf: [0, 0, 0, 0, 0, 0, 0, 0, 1], resolve: async () => "" });
    e.destroy();
    const files = unzipSync(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    const doc = strFromU8(files["word/document.xml"]);
    const notes = strFromU8(files["word/footnotes.xml"]);
    expect(doc).toContain("Prova");
    expect(doc).toContain("1. ");
    expect(doc).toContain("(Ferrer, 2020, p. 4)");
    expect(doc).toContain("TOC \\h");
    expect(doc).toContain("Ferrer, L.");
    expect(doc).toContain("(2020).");
    expect(notes).toContain("La nota.");
    expect(doc).toMatch(/<w:pgSz w:w="11906" w:h="16838"/);
    setCiteData(null, [], "apa");
  });
  it("porta els peus numerats, les referències, la llista de figures i les tasques", async () => {
    const e = new Editor({ extensions: [StarterKit, Caption, CrossRef, CaptionList, TaskList, TaskItem, Markdown] });
    e.commands.setContent("::: figures\n:::\n\nVegeu @fig:b i @tbl:t.\n\n::: caption fig=a\nPrimera\n:::\n\n::: caption tbl=t\nCostos\n:::\n\n::: caption fig=b\nSegona\n:::\n\n- [x] Fet\n- [ ] Pendent", { contentType: "markdown" });
    const b64 = await buildDocx({ doc: e.state.doc, cfg: readPage({}), title: "P", headers: false, pageOf: [0, 1, 1, 1, 2, 2], resolve: async () => "" });
    e.destroy();
    const doc = strFromU8(unzipSync(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))["word/document.xml"]);
    expect(doc).toContain("figura 2");
    expect(doc).toContain("taula 1");
    expect(doc).toContain("Figura 2. ");
    expect(doc).toContain("Figura 1. Primera");
    expect(doc).toContain("☑ ");
    expect(doc).toContain("☐ ");
  });
});
