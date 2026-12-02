// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { AlignBlock, AlignedHeading, AlignedParagraph, TextAlign } from "../../editor/align";
import { FreeBox, escapeFree, parseFreeAttrs, unescapeFree } from "../../editor/freebox";
import { PageBreak } from "../../editor/pagebreak";
import { WikiLink } from "../../editor/wikilink";

const mk = () =>
  new Editor({
    extensions: [
      StarterKit.configure({ underline: false, paragraph: false, heading: false }),
      AlignedParagraph,
      AlignedHeading.configure({ levels: [1, 2, 3] }),
      TextAlign,
      AlignBlock,
      WikiLink,
      PageBreak,
      FreeBox,
      Markdown,
    ],
  });

const load = (md: string) => {
  const e = mk();
  e.commands.setContent(md, { contentType: "markdown" });
  return e;
};
const rt = (md: string) => {
  const e = load(md);
  const out = e.getMarkdown();
  e.destroy();
  return out;
};

describe("Alineació", () => {
  it("llegeix el bloc ::: align i el desa igual", () => {
    const md = "::: align=center\nText centrat\n:::\n\nNormal";
    const e = load(md);
    expect(e.state.doc.child(0).attrs.textAlign).toBe("center");
    expect(e.state.doc.child(1).attrs.textAlign).toBeNull();
    const out = e.getMarkdown();
    expect(out).toContain("::: align=center\nText centrat\n:::");
    expect(rt(out)).toBe(out);
    e.destroy();
  });
  it("funciona amb títols i amb diversos paràgrafs dins del mateix bloc", () => {
    const e = load("::: align=right\n## Títol\n\nUn\n\nDos\n:::");
    const al: string[] = [];
    e.state.doc.forEach((n) => al.push(`${n.type.name}:${n.attrs.textAlign}`));
    expect(al).toEqual(["heading:right", "paragraph:right", "paragraph:right"]);
    e.destroy();
  });
  it("l'ordre canvia només els blocs seleccionats i «esquerra» treu l'atribut", () => {
    const e = load("Primer\n\nSegon");
    e.commands.setTextSelection(2);
    e.commands.setTextAlign("justify");
    expect(e.state.doc.child(0).attrs.textAlign).toBe("justify");
    expect(e.state.doc.child(1).attrs.textAlign).toBeNull();
    e.commands.setTextAlign("left");
    expect(e.getMarkdown()).not.toContain(":::");
    e.destroy();
  });
  it("no toca els paràgrafs de dins de les llistes", () => {
    const e = load("- element");
    e.commands.selectAll();
    e.commands.setTextAlign("center");
    expect(e.getMarkdown()).not.toContain(":::");
    e.destroy();
  });
});

describe("Capa lliure", () => {
  it("una forma desa el tipus, els colors i el text de dins, i es llegeix igual", () => {
    const md = "::: free page=1 x=0 y=0 w=210 h=80 id=cov z=2 shape=rtri fill=#b5132f stroke=none ink=#ffffff fs=36 bold=1\nTreball de\nFi de Grau\n:::";
    const e = load(md);
    const a = e.state.doc.child(0).attrs;
    expect(a).toMatchObject({ shape: "rtri", w: 210, h: 80, fill: "#b5132f", stroke: "none", ink: "#ffffff", fs: 36, bold: true, text: "Treball de\nFi de Grau", src: "" });
    const out = e.getMarkdown();
    expect(out).toContain("shape=rtri h=80 fill=#b5132f stroke=none ink=#ffffff fs=36 bold=1\nTreball de\nFi de Grau\n:::");
    expect(rt(out)).toBe(out);
    e.destroy();
  });
  it("una forma amb valors estranys es queda amb els segurs", () => {
    const a = parseFreeAttrs('shape=hexagon fill="red;x" stroke=#ABC sw=-3');
    expect(a.shape).toBe("");
    expect(a.fill).toBe("");
    expect(a.stroke).toBe("#aabbcc");
    expect(a.sw).toBe(0);
  });
  it("llegeix posició, full i text, i el desa igual", () => {
    const md = "Text\n\n::: free page=2 x=140 y=30.5 w=50 id=abc123\nNota al marge\namb dues línies\n:::";
    const e = load(md);
    const n = e.state.doc.child(1);
    expect(n.type.name).toBe("freeBox");
    expect(n.attrs).toMatchObject({ id: "abc123", page: 2, x: 140, y: 30.5, w: 50, text: "Nota al marge\namb dues línies" });
    const out = e.getMarkdown();
    expect(out).toContain("::: free page=2 x=140 y=30.5 w=50 id=abc123\nNota al marge\namb dues línies\n:::");
    expect(rt(out)).toBe(out);
    e.destroy();
  });
  it("accepta notes buides i valors escrits malament", () => {
    const e = load("::: free page=x w=-4\n\n:::");
    const a = e.state.doc.child(0).attrs;
    expect(a.page).toBe(1);
    expect(a.w).toBe(4);
    expect(a.text).toBe("");
    expect(a.id).toMatch(/^[a-z0-9]+$/);
    e.destroy();
  });
  it("una línia «:::» dins de la nota no tanca el bloc", () => {
    const text = "abans\n:::\ndesprés";
    expect(unescapeFree(escapeFree(text))).toBe(text);
    const e = load(`::: free page=1 x=1 y=1 w=20 id=k\n${escapeFree(text)}\n:::\n\nFi`);
    expect(e.state.doc.child(0).attrs.text).toBe(text);
    expect(e.state.doc.child(1).textContent).toBe("Fi");
    e.destroy();
  });
  it("llegeix atributs en qualsevol ordre", () => {
    expect(parseFreeAttrs(" w=30 y=5 x=10 page=3 id=z9")).toEqual({ id: "z9", page: 3, x: 10, y: 5, w: 30, back: false, z: 0, op: 1, rot: 0, shape: "", h: 0, fill: "", stroke: "", sw: 0, ink: "", fs: 0, bold: false, ta: "" });
    expect(parseFreeAttrs("page=1 x=0 y=0 w=40 id=a back=1 z=3 op=0.4 rot=-15")).toMatchObject({ back: true, z: 3, op: 0.4, rot: -15 });
  });
});

describe("Notes dins del full", async () => {
  const { fitInPage } = await import("../../components/FreeLayer");
  it("recula o estreny la nota perquè no surti del full", () => {
    expect(fitInPage(20, 60, 210)).toEqual({ x: 20, w: 60 });
    expect(fitInPage(190, 60, 210)).toEqual({ x: 146, w: 60 });
    expect(fitInPage(-10, 60, 210)).toEqual({ x: 4, w: 60 });
    expect(fitInPage(10, 400, 210)).toEqual({ x: 4, w: 202 });
    expect(fitInPage(10, 2, 210).w).toBe(8);
  });
});

describe("Menú «/» amb mida de taula", async () => {
  const { parseSlash, filterItems } = await import("../../components/InsertMenu");
  it("llegeix «/taula 3 4», «/taula 3x4» i «/taula 3×4» com a 3 columnes i 4 files", () => {
    for (const t of ["/taula 3 4", "/taula 3x4", "/taula 3 x 4", "/taula 3×4", "/taula 3*4 "]) expect(parseSlash(t)).toEqual({ query: "taula", size: { cols: 3, rows: 4 } });
  });
  it("sense números és el menú de sempre; amb un sol número, 3 files", () => {
    expect(parseSlash("/tau")).toEqual({ query: "tau", size: null });
    expect(parseSlash("/taula 5")).toEqual({ query: "taula", size: { cols: 5, rows: 3 } });
    expect(parseSlash("/taula 99 999")).toBeNull();
    expect(parseSlash("/taula 40 2")?.size).toEqual({ cols: 20, rows: 2 });
    expect(parseSlash("text normal")).toBeNull();
  });
  it("amb mida, el menú només ofereix la taula; sense, filtra per nom i sense accents", () => {
    expect(filterItems("taula", { cols: 3, rows: 4 }).map((i) => i.id)).toEqual(["taula"]);
    expect(filterItems("tit", null).map((i) => i.id)).toEqual(["h1", "h2", "h3"]);
    expect(filterItems("subtitol", null).map((i) => i.id)).toEqual(["h3"]);
  });
});
