// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { Bibliography, Citation, setCiteData } from "../../editor/citation";
import { docMarkdown, Footnote, prepareFootnotes } from "../../editor/footnote";
import { citeLabel, libraryRefs, entryMarkdown, entryText, fromCslJson, locatorText, newRefId, parseBibtex, parseCite, readRefs, toCsl, yearSuffixes } from "../cite";

const RAW = [
  { id: "ferrer2020", type: "book", author: [{ family: "Ferrer", given: "Laia Maria" }], issued: { "date-parts": [[2020]] }, title: "L'atenció lenta", publisher: "Edicions 62" },
  { id: "puig2019", type: "article-journal", author: ["Puig, Marc", "Soler, Anna"], issued: 2019, title: "Ritmes de lectura", "container-title": "Revista de Psicologia", volume: 12, issue: "3", page: "45–60", DOI: "https://doi.org/10.1/abc" },
  { id: "gencat", type: "webpage", author: [{ literal: "Generalitat de Catalunya" }], title: "Pla de lectura", "container-title": "gencat.cat", URL: "https://gencat.cat/pla" },
  { id: "tres", type: "book", author: ["Abril, Pere", "Bosch, Jan", "Coll, Rita"], issued: 2021, title: "Tres veus" },
  { title: "sense id" },
];

describe("Fonts (CSL)", () => {
  const refs = readRefs(RAW);
  const by = new Map(refs.map((r) => [r.id, r]));
  it("llegeix les fonts tolerant noms escrits com a text i anys solts", () => {
    expect(refs.map((r) => r.id)).toEqual(["ferrer2020", "puig2019", "gencat", "tres"]);
    expect(by.get("puig2019")!.author[1]).toEqual({ family: "Soler", given: "Anna" });
    expect(by.get("puig2019")!.year).toBe(2019);
    expect(by.get("puig2019")!.doi).toBe("10.1/abc");
  });
  it("formata les entrades en APA", () => {
    expect(entryText(by.get("ferrer2020")!)).toBe("Ferrer, L. M. (2020). L'atenció lenta. Edicions 62.");
    expect(entryText(by.get("puig2019")!)).toBe("Puig, M. i Soler, A. (2019). Ritmes de lectura. Revista de Psicologia, 12(3), 45-60. https://doi.org/10.1/abc");
    expect(entryText(by.get("gencat")!)).toBe("Generalitat de Catalunya. (s. d.). Pla de lectura. gencat.cat. https://gencat.cat/pla");
    expect(entryMarkdown(by.get("ferrer2020")!)).toBe("Ferrer, L. M. (2020). *L'atenció lenta.* Edicions 62.");
  });
  it("cites al text en APA i numèriques", () => {
    const num = new Map([["puig2019", 1], ["ferrer2020", 2]]);
    expect(citeLabel([{ id: "ferrer2020", locator: "23" }], by, "apa", num).text).toBe("(Ferrer, 2020, p. 23)");
    expect(citeLabel([{ id: "puig2019" }, { id: "tres" }], by, "apa", num).text).toBe("(Puig i Soler, 2019; Abril et al., 2021)");
    expect(citeLabel([{ id: "ferrer2020", locator: "3-5" }], by, "num", num).text).toBe("[2, pp. 3-5]");
    expect(citeLabel([{ id: "nou" }], by, "apa", num).missing).toEqual(["nou"]);
  });
  it("llegeix la sintaxi de Pandoc", () => {
    expect(parseCite("@ferrer2020, p. 23; @puig2019")).toEqual([{ id: "ferrer2020", locator: "p. 23" }, { id: "puig2019" }]);
    expect(parseCite("no és una cita")).toBeNull();
    expect(locatorText("cap. 3")).toBe("cap. 3");
  });
  it("crea claus noves sense repetir-ne", () => {
    expect(newRefId({ author: [{ family: "Ferrer" }], year: 2020, title: "" }, ["ferrer2020"])).toBe("ferrer2020a");
    expect(newRefId({ author: [{ literal: "Àrea Metropolitana" }], title: "x" }, [])).toBe("areametropolitana");
  });
  it("desa en CSL i conserva les claus desconegudes", () => {
    const r = by.get("ferrer2020")!;
    const csl = toCsl({ ...r, raw: { ...r.raw, note: "meva" } });
    expect(csl).toMatchObject({ id: "ferrer2020", issued: { "date-parts": [[2020]] }, note: "meva" });
    expect(readRefs([csl])[0].author).toEqual([{ family: "Ferrer", given: "Laia Maria" }]);
  });
});

describe("Cites i bibliografia al document", () => {
  const mk = () => new Editor({ extensions: [StarterKit.configure({ heading: { levels: [1, 2, 3] } }), Footnote, Citation, Bibliography, Markdown] });
  const roundtrip = (md: string) => {
    const e = mk();
    e.commands.setContent(prepareFootnotes(md), { contentType: "markdown" });
    const out = docMarkdown(e).replace(/\s+$/, "");
    e.destroy();
    return out;
  };
  it("conserva les cites i escriu la bibliografia ordenada", () => {
    setCiteData(null, readRefs(RAW), "apa");
    const md = "Ho diu [@puig2019, p. 3] i també [@ferrer2020; @tres].\n\n::: bibliography\n- vella\n:::";
    const out = roundtrip(md);
    expect(out).toContain("[@puig2019, p. 3]");
    expect(out).toContain("[@ferrer2020; @tres]");
    expect(out).toContain("::: bibliography\n- Abril, P., Bosch, J. i Coll, R. (2021). *Tres veus.*\n- Ferrer, L. M.");
    expect(out).not.toContain("vella");
    expect(roundtrip(out)).toBe(out);
  });
  it("en estil numèric, per ordre de cita", () => {
    setCiteData(null, readRefs(RAW), "num");
    const out = roundtrip("A [@puig2019]. B [@ferrer2020].\n\n::: bibliography\n:::");
    expect(out).toContain("::: bibliography\n1. Puig, M.");
    expect(out).toContain("\n2. Ferrer, L. M.");
    setCiteData(null, [], "apa");
  });
  it("una cita seguida de dos punts també és una cita", () => {
    setCiteData(null, readRefs(RAW), "apa");
    const out = roundtrip("El marc de referència [@puig2019]:\n\n::: bibliography\n:::");
    expect(out).toContain("::: bibliography\n- Puig, M.");
    expect(roundtrip("[@puig2019]: https://x.cat")).not.toContain("Puig, M.");
  });
  it("no confon enllaços ni notes amb cites", () => {
    const out = roundtrip("Un [@enllaç](https://x.cat) i una nota[^1].\n\n[^1]: text");
    expect(out).toContain("[@enllaç](https://x.cat)");
  });
});

describe("Chicago, lletres i importació", () => {
  const refs = readRefs([...RAW, { id: "ferrer2020b", type: "book", author: [{ family: "Ferrer", given: "Laia Maria" }], issued: 2020, title: "Altres ritmes" }]);
  const by = new Map(refs.map((r) => [r.id, r]));
  const suf = yearSuffixes(refs);
  it("distingeix fonts del mateix autor i any amb a, b", () => {
    expect(suf.get("ferrer2020b")).toBe("a");
    expect(suf.get("ferrer2020")).toBe("b");
    expect(citeLabel([{ id: "ferrer2020" }], by, "apa", new Map(), suf).text).toBe("(Ferrer, 2020b)");
    expect(suf.has("puig2019")).toBe(false);
  });
  it("cita i entrada en estil Chicago", () => {
    expect(citeLabel([{ id: "puig2019", locator: "47" }], by, "chicago", new Map()).text).toBe("(Puig i Soler 2019, 47)");
    expect(entryText(by.get("puig2019")!, "chicago")).toBe("Puig, Marc i Anna Soler. 2019. «Ritmes de lectura». Revista de Psicologia 12 (3): 45-60. https://doi.org/10.1/abc.");
  });
  it("cita i entrades en estil Vancouver", () => {
    const num = new Map([["puig2019", 1]]);
    expect(citeLabel([{ id: "puig2019", locator: "47" }], by, "vancouver", num).text).toBe("[1, p. 47]");
    expect(entryText(by.get("puig2019")!, "vancouver")).toBe("Puig M, Soler A. Ritmes de lectura. Revista de Psicologia. 2019;12(3):45-60. doi:10.1/abc");
    expect(entryText(by.get("ferrer2020")!, "vancouver")).toBe("Ferrer LM. L'atenció lenta. Edicions 62; 2020.");
    expect(entryText(by.get("gencat")!, "vancouver")).toBe("Generalitat de Catalunya. Pla de lectura [Internet]. gencat.cat; s. d. Disponible a: https://gencat.cat/pla");
    const set = readRefs([{ id: "molts", type: "article-journal", author: ["A, Anna", "B, Bet", "C, Cesc", "D, Dani", "E, Eva", "F, Fe", "G, Gil"], issued: 2022, title: "Molts autors.", "container-title": "Rev" }]);
    expect(entryText(set[0], "vancouver")).toBe("A A, B B, C C, D D, E E, F F, et al. Molts autors. Rev. 2022.");
  });
  it("fonts d'altres documents, sense repetir-ne", () => {
    const own = readRefs([RAW[0]]);
    const docs = [
      { path: "A.md", title: "A", references: [RAW[0], RAW[1]] },
      { path: "B.md", title: "B", references: [{ ...RAW[1], id: "altra-clau" }, RAW[3]] },
      { path: "Jo.md", title: "Jo", references: [RAW[2]] },
    ];
    const l = libraryRefs(docs, "Jo.md", own);
    expect(l.map((x) => [x.ref.id, x.from])).toEqual([["tres", "B"], ["puig2019", "A"]]);
  });
  it("llegeix BibTeX de Zotero", () => {
    const bib = `@article{garcia2018,
  title = {La {\\'e}poca dels {M}ercats},
  author = {Garc{\\'i}a, Joan and Vidal, Marta},
  journal = {Revista d'Hist{\\\`o}ria},
  year = {2018}, volume = 4, number = {2},
  pages = {10--20},
  doi = {10.1234/xyz}
}
@book{puig2001, author = "Puig, Pere", title = "Llibre", publisher = {Proa}, year = 2001}`;
    const out = readRefs(parseBibtex(bib));
    expect(out.map((r) => r.id)).toEqual(["garcia2018", "puig2001"]);
    expect(out[0].title).toBe("La época dels Mercats");
    expect(out[0].author[0]).toEqual({ family: "García", given: "Joan" });
    expect(out[0].container).toBe("Revista d'Història");
    expect(out[0].page).toBe("10-20");
    expect(out[0].type).toBe("article-journal");
    expect(out[1].publisher).toBe("Proa");
  });
  it("converteix la resposta de doi.org", () => {
    const r = fromCslJson({ type: "journal-article", title: "Un article", author: [{ family: "Roca", given: "Anna" }], issued: { "date-parts": [[2015, 3]] }, "container-title": "Natura", DOI: "10.1/n" }, ["roca2015"]);
    expect(r.id).toBe("roca2015a");
    expect(r.type).toBe("article-journal");
  });
});
