// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exportPptx, toRuns } from "../pptx";
import { pptxToSlides } from "../pptxImport";
import { mdToJson } from "../../editor/slideKit";
import { parseSlides } from "../slides";

const fixture = () => {
  const b = readFileSync("src/lib/__tests__/fixtures/prova.pptx");
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};

describe("importar PowerPoint", () => {
  it("llegeix títols, dissenys, punts, columnes, imatges, taules, fons i notes", async () => {
    const r = await pptxToSlides(fixture());
    const s = r.slides;
    expect(r.ratio).toBe("16:9");
    // Plantilla per defecte de PowerPoint: fons blanc i accent blau → «Mar» (clar, amb accent blau).
    expect(r.theme).toBe("mar");
    expect(s).toHaveLength(6);
    expect(s[0]).toMatchObject({ layout: "title", title: "Viatge a Menorca", body: "Albert Mora · 2026" });
    expect(s[0].notes).toBe("Bon dia a tothom.\nAvui parlo de Menorca.");
    expect(s[1].layout).toBe("content");
    expect(s[1].body).toBe("- Platges verges\n   - Cala Macarella\n- Camí de Cavalls\n- **Gastronomia**");
    expect(s[2]).toMatchObject({ layout: "two", body: "Primavera", body2: "Estiu" });
    expect(s[3]).toMatchObject({ layout: "image", title: "Mapa", body: "![](inkfold-img:1)" });
    expect(r.images).toHaveLength(1);
    expect(s[4].layout).toBe("blank");
    expect(s[4].bg).toBe("#1F2A37");
    expect(s[4].boxes.map((b) => b.md)).toEqual(["Text lliure", '::: align=center\n<span style="color:#b06c62">Centrat</span>\n:::', "| Dia | Lloc |\n| --- | --- |\n| 1 | Ciutadella |"]);
    expect(s[4].boxes[0]).toMatchObject({ x: 7.5, y: 13.3 });
    expect(s[5]).toMatchObject({ layout: "section", title: "Segona part", body: "Pressupost" });
    // El Markdown que en surt es torna a llegir igual.
    expect(parseSlides(r.markdown).map((x) => x.layout)).toEqual(s.map((x) => x.layout));
  });
});

describe("exportar a PowerPoint", () => {
  it("passa el format del text a pptxgenjs", () => {
    const runs = toRuns(mdToJson("Hola **món** i *tu*\n\n- u\n   - dos"), { fontSize: 18, accent: "#000", headFont: "Literata" });
    expect(runs.map((r) => r.text)).toEqual(["Hola ", "món", " i ", "tu", "u", "dos"]);
    expect(runs[1].options.bold).toBe(true);
    expect(runs[3].options.italic).toBe(true);
    expect(runs[3].options.breakLine).toBe(true);
    expect(runs[4].options).toMatchObject({ bullet: { characterCode: "2022" }, indentLevel: 0 });
    expect(runs[5].options).toMatchObject({ indentLevel: 1 });
  });

  it("fa un .pptx que es pot tornar a llegir", async () => {
    const slides = parseSlides("# Hola\n\nSubtítol\n\n::: notes\nNota\n:::\n\n---\n\n<!-- layout: two -->\n\n## Dues\n\n- a\n- b\n\n::: col\nDreta\n:::");
    const b64 = await exportPptx(slides, { theme: "verd", ratio: "16:9", transition: "fade" }, "Prova");
    const bin = Buffer.from(b64, "base64");
    const back = await pptxToSlides(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
    expect(back.slides).toHaveLength(2);
    expect(back.slides[0].notes).toBe("Nota");
    const texts = back.slides.flatMap((s) => [s.title, s.body, s.body2, ...s.boxes.map((x) => x.md)]).join("\n");
    for (const t of ["Hola", "Subtítol", "Dues", "Dreta"]) expect(texts).toContain(t);
    // Totes les diapositives tenien el fons verd: és el tema, no un fons propi de cada una.
    expect(back.theme).toBe("verd");
    expect(back.slides[1].bg).toBeUndefined();
    const JSZip = (await import("jszip")).default;
    const z = await JSZip.loadAsync(bin);
    const x = await z.file("ppt/slides/slide1.xml")!.async("string");
    expect(x).toMatch(/<p:transition spd="med"><p:fade\/><\/p:transition>(<p:timing|<p:extLst|<\/p:sld>)/);
  });
});
