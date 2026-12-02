import { describe, expect, it } from "vitest";
import { imageMarkdown, parseLayout } from "../../editor/media";
import { freeImageOf, freeToMarkdown } from "../../editor/freebox";

describe("Imatges: text al voltant i lliures", () => {
  it("llegeix i escriu «ajustat» (text al voltant)", () => {
    expect(parseLayout("40% · esquerra · ajustat")).toEqual({ title: null, width: 40, align: "left", wrap: true });
    expect(parseLayout("dreta")).toMatchObject({ align: "right", wrap: false });
    expect(imageMarkdown({ src: "adjunts/a b.png", alt: "x", width: 35, align: "right", wrap: true })).toBe('![x](adjunts/a%20b.png "35% · dreta · ajustat")');
    // Al centre no té sentit: no s'escriu.
    expect(imageMarkdown({ src: "a.png", align: "center", wrap: true })).toBe("![](a.png)");
  });
  it("imatge lliure dins d'un bloc free", () => {
    const md = freeToMarkdown({ id: "i1", page: 2, x: 10, y: 20, w: 50, text: "", src: "adjunts/foto 1.png", alt: "Foto" });
    expect(md).toBe("::: free page=2 x=10 y=20 w=50 id=i1\n![Foto](adjunts/foto%201.png)\n:::");
    expect(freeImageOf("![Foto](adjunts/foto%201.png)")).toEqual({ src: "adjunts/foto 1.png", alt: "Foto" });
    expect(freeImageOf("Text normal")).toBeNull();
  });
  it("imatge lliure: darrere del text, ordre, transparència i gir es desen només si cal", () => {
    const base = { id: "a1", page: 2, x: 10, y: 20, w: 50, text: "", src: "adjunts/f.png", alt: "" };
    expect(freeToMarkdown(base)).toBe("::: free page=2 x=10 y=20 w=50 id=a1\n![](adjunts/f.png)\n:::");
    expect(freeToMarkdown({ ...base, back: true, z: 2, op: 0.5, rot: 30 })).toBe("::: free page=2 x=10 y=20 w=50 id=a1 back=1 z=2 op=0.5 rot=30\n![](adjunts/f.png)\n:::");
  });
});
