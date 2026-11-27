// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { WikiLink } from "../../editor/wikilink";
import { Highlight, TextColor } from "../../editor/color";
import { dateCa, Image, parseLayout, Signature } from "../../editor/media";
import { docMarkdown, Footnote, prepareFootnotes } from "../../editor/footnote";
import { fold, parseDoc, serializeDoc } from "../doc";
import { Toc, tocEntries } from "../../editor/toc";

const mk = () =>
  new Editor({
    extensions: [StarterKit.configure({ underline: false, heading: { levels: [1, 2, 3] }, link: { openOnClick: false } }), WikiLink, TextColor, Highlight, Image, Signature, Footnote, Toc, Markdown],
  });

const roundtrip = (md: string) => {
  const e = mk();
  // Com fa l'editor: les definicions de notes es treuen abans i es tornen a posar al final.
  e.commands.setContent(prepareFootnotes(md), { contentType: "markdown" });
  // En desar, serializeDoc treu els salts de línia finals (p. ex. el paràgraf buit després d'una imatge).
  const out = docMarkdown(e).replace(/\s+$/, "");
  e.destroy();
  return out;
};

describe("Markdown d'anada i tornada", () => {
  it("conserva els enllaços interns [[...]]", () => {
    expect(roundtrip("Ho vaig llegir a [[Ritme i atenció]] ahir.")).toBe("Ho vaig llegir a [[Ritme i atenció]] ahir.");
    expect(roundtrip("Vegeu [[Ritme i atenció|aquesta lectura]].")).toContain("[[Ritme i atenció|aquesta lectura]]");
  });
  it("conserva títols, llistes, cites, codi i format", () => {
    const md = "## Títol\n\nText amb **negreta**, *cursiva* i `codi`.\n\n- u\n- dos\n\n1. primer\n2. segon\n\n> Una cita\n\n```\nbloc\n```\n\n---\n\n[web](https://softcatala.org)";
    const out = roundtrip(md);
    for (const frag of ["## Títol", "**negreta**", "*cursiva*", "`codi`", "- u", "1. primer", "> Una cita", "```", "[web](https://softcatala.org)"]) expect(out).toContain(frag);
  });
  it("és estable: desar dues vegades dona el mateix", () => {
    const md = "Paràgraf amb l'apòstrof i la l·l.\n\n- [[A]] i [[B]]\n\n> cita";
    const a = roundtrip(md);
    expect(roundtrip(a)).toBe(a);
  });
});

describe("Color del text i ressaltat", () => {
  it("conserva el color i el ressaltat com a HTML en línia", () => {
    const md = 'Un <span style="color:#b06c62">tros vermell</span> i un <mark style="background:#f3de9c">tros ressaltat</mark>.';
    expect(roundtrip(md)).toBe(md);
  });
  it("combina color, ressaltat i format sense perdre res", () => {
    const md = 'Text <span style="color:#47705f">amb **negreta** dins</span> i <mark style="background:#dce7df"><span style="color:#a8322d">tot alhora</span></mark>.';
    const a = roundtrip(md);
    for (const frag of ["#47705f", "**negreta**", "#dce7df", "#a8322d", "tot alhora"]) expect(a).toContain(frag);
    expect(roundtrip(a)).toBe(a);
  });
  it("normalitza colors escrits a mà i accepta <mark> amb background-color", () => {
    const a = roundtrip('Hola <span style="color: #B06C62;">món</span> i <mark style="background-color:#FFF">blanc</mark>');
    expect(a).toContain('<span style="color:#b06c62">món</span>');
    expect(a).toContain('<mark style="background:#ffffff">blanc</mark>');
  });
  it("deixa intacte l'HTML que no és un color", () => {
    const a = roundtrip('Un <span class="x">tros</span> qualsevol');
    expect(a).toContain("tros");
  });
  it("és estable a dins de llistes i títols", () => {
    const md = '## Títol <span style="color:#5f7896">blau</span>\n\n- punt <mark style="background:#f3d9d1">rosa</mark>';
    const a = roundtrip(md);
    expect(a).toContain('<span style="color:#5f7896">blau</span>');
    expect(a).toContain('<mark style="background:#f3d9d1">rosa</mark>');
    expect(roundtrip(a)).toBe(a);
  });
});

describe("Imatges i signatures", () => {
  it("una imatge sola en una línia és un bloc i torna igual", () => {
    const md = "Abans.\n\n![Gràfic de vendes](adjunts/vendes.png)\n\nDesprés.";
    expect(roundtrip(md)).toBe(md);
  });
  it("desa la mida i l'alineació al títol, en paraules", () => {
    const md = '![Logo](adjunts/logo%20nou.png "60% · dreta")';
    expect(roundtrip(md)).toBe(md);
    const e = mk();
    e.commands.setContent(md, { contentType: "markdown" });
    const img = e.state.doc.firstChild!;
    expect(img.type.name).toBe("image");
    expect(img.attrs).toMatchObject({ src: "adjunts/logo nou.png", alt: "Logo", width: 60, align: "right" });
    e.destroy();
  });
  it("conserva un títol propi i l'hi afegeix la mida", () => {
    expect(parseLayout("Foto de l'equip | 40%")).toMatchObject({ title: "Foto de l'equip", width: 40, align: "center" });
    expect(parseLayout("Només un títol")).toMatchObject({ title: "Només un títol", width: null, align: "center" });
    expect(roundtrip('![x](a.png "Foto | 40% · esquerra")')).toBe('![x](a.png "Foto | 40% · esquerra")');
  });
  it("no perd una imatge enmig d'un paràgraf", () => {
    const out = roundtrip("Text amb ![icona](adjunts/i.png) al mig.");
    expect(out).toContain("adjunts/i.png");
    expect(out).toContain("Text amb");
  });
  it("la signatura és un bloc llegible amb la imatge a dins", () => {
    const md = '::: signature name="Laia Ferrer" role="Responsable de projectes" place="Barcelona" date="2026-11-27"\n![Signatura](adjunts/signatura-laia.png)\n:::';
    expect(roundtrip(md)).toBe(md);
    const e = mk();
    e.commands.setContent(md + "\n\nText final.", { contentType: "markdown" });
    expect(e.state.doc.firstChild!.attrs).toMatchObject({ name: "Laia Ferrer", src: "adjunts/signatura-laia.png", width: 40, align: "left" });
    expect(e.state.doc.childCount).toBe(2);
    e.destroy();
  });
  it("la mida i l'alineació de la signatura només s'escriuen si canvien", () => {
    const md = '::: signature name="Pau" date="2026-01-05" width=30 align=dreta\n![Signatura](adjunts/s.png)\n:::';
    expect(roundtrip(md)).toBe(md);
  });
  it("escriu la data en català", () => {
    expect(dateCa("2026-11-27")).toBe("27 de novembre de 2026");
    expect(dateCa("2026-04-03")).toBe("3 d'abril de 2026");
    expect(dateCa("2026-10-12")).toBe("12 d'octubre de 2026");
  });
});

describe("Notes al peu", () => {
  it("conserva les notes en sintaxi estàndard", () => {
    const md = "Una afirmació[^1] i una altra[^2].\n\n[^1]: Font: Idescat, 2025.\n[^2]: Vegeu l'annex.";
    expect(roundtrip(md)).toBe(md);
  });
  it("renumera per ordre d'aparició i posa les definicions al final", () => {
    const md = "Primer[^b] i després[^a].\n\n[^a]: Nota A.\n\nText del mig.\n\n[^b]: Nota B,\n    que continua aquí.";
    expect(roundtrip(md)).toBe("Primer[^1] i després[^2].\n\nText del mig.\n\n[^1]: Nota B, que continua aquí.\n[^2]: Nota A.");
  });
  it("funciona dins de llistes, títols i taules, i amb format", () => {
    const md = "## Títol[^1]\n\n- punt amb **nota**[^2]\n\n[^1]: Al títol.\n[^2]: A la llista.";
    const a = roundtrip(md);
    expect(a).toBe(md);
    expect(roundtrip(a)).toBe(a);
  });
  it("no confon una definició dins d'un bloc de codi", () => {
    const md = "Text[^1].\n\n```\n[^9]: això és codi\n```\n\n[^1]: Nota.";
    const a = roundtrip(md);
    expect(a).toContain("[^9]: això és codi");
    expect(a).toContain("[^1]: Nota.");
  });
  it("una crida sense definició queda com a nota buida", () => {
    expect(roundtrip("Text[^x] sol.")).toBe("Text[^1] sol.\n\n[^1]:");
  });
});

describe("Frontmatter", () => {
  it("llegeix i escriu sense perdre claus desconegudes", () => {
    const src = "---\ntitle: Elogi\ntags: [assaig, atenció]\naliases: [lentitud]\n---\n\nCos\n";
    const d = parseDoc(src);
    expect(d.front.title).toBe("Elogi");
    expect(d.front.tags).toEqual(["assaig", "atenció"]);
    expect(d.body).toBe("Cos\n");
    const back = serializeDoc(d.front, d.body);
    expect(parseDoc(back).front.aliases).toEqual(["lentitud"]);
  });
  it("tolera fitxers sense frontmatter o amb YAML trencat", () => {
    expect(parseDoc("Només text").body).toBe("Només text");
    expect(parseDoc("---\n: : :\n---\nCos").body).toContain("Cos");
  });
});

describe("Plegat d'accents", () => {
  it("manté la llargada i ignora accents i majúscules", () => {
    const s = "Temps LÈNT, l·lusió";
    expect(fold(s, true, false)).toBe("temps lent, l·lusio");
    expect(fold(s, true, false).length).toBe(s.length);
  });
});

describe("Índex automàtic", () => {
  it("es desa amb la llista dels títols i en llegir-lo s'ignora la llista vella", () => {
    const md = "::: toc\n- Un títol que ja no hi és\n:::\n\n# Introducció\n\nText.\n\n## Objectius\n\n### Detall\n\n## Mètode";
    const out = roundtrip(md);
    expect(out).toContain("::: toc\n- Introducció\n  - Objectius\n    - Detall\n  - Mètode\n:::");
    expect(out).not.toContain("ja no hi és");
    expect(roundtrip(out)).toBe(out);
  });
  it("respecta els nivells i un índex sense títols", () => {
    expect(roundtrip("::: toc levels=1\n:::\n\n# A\n\n## B")).toContain("::: toc levels=1\n- A\n:::");
    expect(roundtrip("::: toc\n:::\n\nNomés text.")).toBe("::: toc\n:::\n\nNomés text.");
  });
  it("llista només els títols de primer nivell amb text", () => {
    const e = mk();
    e.commands.setContent("# A\n\n#\n\n> ## dins d'una cita\n\n## B", { contentType: "markdown" });
    expect(tocEntries(e.state.doc).map((x) => x.text)).toEqual(["A", "B"]);
    e.destroy();
  });
});
