// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { Caption, CrossRef, captionNumbers } from "../../editor/caption";
import { MathBlock, MathInline, equationNumbers, mathml } from "../../editor/math";
import { buildDocx } from "../docx";
import { mathmlToOmml } from "../omml";
import { readPage } from "../page";

const load = (md: string) => {
  const e = new Editor({ extensions: [StarterKit, Caption, CrossRef, MathInline, MathBlock, Markdown] });
  e.commands.setContent(md, { contentType: "markdown" });
  return e;
};

describe("Equacions", () => {
  const md = "La massa $E = mc^2$ i l'àrea $\\pi r^2$, vegeu @eq:integral.\n\n$$\n\\int_0^1 x^2\\,dx = \\frac{1}{3}\n$$ {#eq:integral}\n\n$$\na^2 + b^2 = c^2\n$$\n\n$$\n\\sum_{i=1}^{n} i\n$$ {#eq:suma}";
  it("es llegeixen i es desen igual, amb etiqueta i número", () => {
    const e = load(md);
    const json = JSON.stringify(e.getJSON());
    expect(json).toContain('"latex":"E = mc^2"');
    expect(json).toContain('"label":"integral"');
    expect([...equationNumbers(e.state.doc)]).toEqual([["integral", 1], ["suma", 2]]);
    expect(captionNumbers(e.state.doc).get("eq:suma")?.num).toBe(2);
    const out = e.getMarkdown();
    expect(out).toContain("La massa $E = mc^2$ i l'àrea $\\pi r^2$, vegeu @eq:integral.");
    expect(out).toContain("$$\n\\int_0^1 x^2\\,dx = \\frac{1}{3}\n$$ {#eq:integral}");
    expect(out).toContain("$$\na^2 + b^2 = c^2\n$$\n");
    const again = load(out);
    expect(again.getMarkdown()).toBe(out);
    e.destroy();
    again.destroy();
  });
  it("els preus amb $ no són equacions", () => {
    const e = load("Costa $5 i l'altre $10, total 15$.");
    expect(JSON.stringify(e.getJSON())).not.toContain("mathInline");
    e.destroy();
  });
  it("passen a OMML (equacions de Word)", async () => {
    const x = mathmlToOmml(await mathml("\\frac{a}{b} + \\sqrt{x^2} + \\sum_{i=1}^{n} i + \\left( y \\right)", false), false)!;
    expect(x).toContain("<m:f><m:num>");
    expect(x).toContain("<m:rad>");
    expect(x).toContain("<m:sSup>");
    expect(x).toContain('<m:chr m:val="∑"/>');
    expect(x).toContain('<m:begChr m:val="("/>');
    expect(x).not.toContain("annotation");
  });
  it("a Word surten com a equacions, amb el número i les referències", async () => {
    const e = load(md);
    const b64 = await buildDocx({ doc: e.state.doc, cfg: readPage({}), title: "P", headers: false, pageOf: [0, 0, 0, 0], resolve: async () => "" });
    e.destroy();
    const doc = strFromU8(unzipSync(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))["word/document.xml"]);
    expect((doc.match(/<m:oMath[ >]/g) || []).length).toBe(5);
    expect(doc).toContain("(1)");
    expect(doc).toContain("(2)");
    expect(doc).toContain("equació (1)");
  });
});
