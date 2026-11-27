// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { Column, Columns, scanColumns } from "../../editor/columns";
import { docMarkdown, Footnote, prepareFootnotes } from "../../editor/footnote";
import { Image, Signature } from "../../editor/media";

const mk = () => new Editor({ extensions: [StarterKit.configure({ heading: { levels: [1, 2, 3] } }), Footnote, Image, Signature, Columns, Column, Markdown] });
const roundtrip = (md: string) => {
  const e = mk();
  e.commands.setContent(prepareFootnotes(md), { contentType: "markdown" });
  const out = docMarkdown(e).replace(/\s+$/, "");
  const json = e.getJSON();
  e.destroy();
  return { out, json };
};

describe("Columnes", () => {
  const md = ":::: {.columns}\n::: {.column}\n## Esquerra\n\nText **fort**.\n\n- u\n- dos\n:::\n::: {.column}\nDreta amb nota[^1].\n:::\n::::\n\nDesprés.\n\n[^1]: La nota.";
  it("llegeix i desa el format de Pandoc", () => {
    const { out, json } = roundtrip(md);
    expect(json.content?.[0].type).toBe("columns");
    expect(json.content?.[0].content?.length).toBe(2);
    expect(out).toContain(":::: {.columns}\n::: {.column}\n## Esquerra");
    expect(out).toContain("::: {.column}\nDreta amb nota[^1].\n:::\n::::");
    expect(out).toContain("Després.");
    expect(roundtrip(out).out).toBe(out);
  });
  it("respecta blocs ::: niats dins d'una columna", () => {
    const src = ':::: {.columns}\n::: {.column}\n::: signature name="Laia"\n![Signatura](adjunts/s.png)\n:::\n:::\n::: {.column}\nB\n:::\n::::\n';
    const r = scanColumns(src);
    expect(r?.cols.length).toBe(2);
    expect(r?.cols[0]).toContain("::: signature");
  });
  it("no confon un bloc mal tancat amb columnes", () => {
    expect(scanColumns(":::: {.columns}\n::: {.column}\nA\n")).toBeNull();
  });
});

describe("Final del document", () => {
  it("no desa el paràgraf buit del final com a &nbsp;", () => {
    const e = mk();
    e.commands.setContent("Text.\n\n:::: {.columns}\n::: {.column}\nA\n:::\n::: {.column}\nB\n:::\n::::", { contentType: "markdown" });
    e.commands.insertContentAt(e.state.doc.content.size, { type: "paragraph" });
    expect(docMarkdown(e).endsWith("::::")).toBe(true);
    e.destroy();
  });
});
