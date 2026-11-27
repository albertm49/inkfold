import { describe, expect, it } from "vitest";
import { buildIndex, cleanContext, graphData, type RawDoc } from "../links";

const L = (target: string, line = 0, context = "") => ({ target, label: null, line, context });
const RAW: RawDoc[] = [
  { path: "Assaigs/Elogi.md", front: "title: Elogi de la lentitud\ntags: [assaig]\naliases: [Elogi]", links: [L("Ritme i atenció"), L("ritme i atencio#Inici"), L("No existeix")], modified: 0, words: 10 },
  { path: "Assaigs/Ritme i atenció.md", front: "", links: [L("Elogi de la lentitud")], modified: 0, words: 5 },
  { path: "Feina/Ritme i atenció.md", front: "", links: [], modified: 0, words: 1 },
  { path: "Altres/Sol.md", front: "tags: assaig, sol", links: [L("Feina/Ritme i atenció")], modified: 0, words: 1 },
  { path: "Orfe.md", front: "", links: [], modified: 0, words: 1 },
];

describe("Enllaços", () => {
  const idx = buildIndex(RAW);
  it("resol pel nom, el títol, els àlies i la ruta, sense accents ni majúscules", () => {
    expect(idx.resolve("Elogi de la lentitud")).toBe("Assaigs/Elogi.md");
    expect(idx.resolve("elogi")).toBe("Assaigs/Elogi.md");
    expect(idx.resolve("Feina/Ritme i atenció")).toBe("Feina/Ritme i atenció.md");
    expect(idx.resolve("No existeix")).toBeNull();
  });
  it("amb dos documents amb el mateix nom, tria el de la mateixa carpeta", () => {
    expect(idx.resolve("Ritme i atenció", "Assaigs/Elogi.md")).toBe("Assaigs/Ritme i atenció.md");
    expect(idx.resolve("ritme i atencio#Inici", "Feina/Altre.md")).toBe("Feina/Ritme i atenció.md");
  });
  it("backlinks i enllaços sortints", () => {
    expect(idx.backlinks("Assaigs/Elogi.md").map((e) => e.from)).toEqual(["Assaigs/Ritme i atenció.md"]);
    expect(idx.outgoing("Assaigs/Elogi.md").map((e) => e.to)).toEqual(["Assaigs/Ritme i atenció.md", "Assaigs/Ritme i atenció.md", null]);
    expect(idx.byPath.get("Altres/Sol.md")!.tags).toEqual(["assaig", "sol"]);
  });
  it("graf: sense duplicats, amb filtres, fantasmes i graf local", () => {
    const g = graphData(idx, { ghosts: false, orphans: false, folder: "", tag: "" });
    expect(g.links).toHaveLength(2);
    expect(g.nodes.map((n) => n.id).sort()).toEqual(["Altres/Sol.md", "Assaigs/Elogi.md", "Assaigs/Ritme i atenció.md", "Feina/Ritme i atenció.md"]);
    const withAll = graphData(idx, { ghosts: true, orphans: true, folder: "", tag: "" });
    expect(withAll.nodes.some((n) => n.ghost && n.label === "No existeix")).toBe(true);
    expect(withAll.nodes.some((n) => n.id === "Orfe.md")).toBe(true);
    expect(graphData(idx, { ghosts: false, orphans: true, folder: "", tag: "assaig" }).nodes).toHaveLength(2);
    const local = graphData(idx, { ghosts: false, orphans: true, folder: "", tag: "", center: "Altres/Sol.md", depth: 1 });
    expect(local.nodes.map((n) => n.id).sort()).toEqual(["Altres/Sol.md", "Feina/Ritme i atenció.md"]);
  });
  it("neteja el context", () => {
    expect(cleanContext("- Veg. [[Elogi|l'elogi]] i **[[Ritme#Inici]]** a [web](https://x.cat)")).toBe("Veg. l'elogi i Ritme a web");
  });
});
