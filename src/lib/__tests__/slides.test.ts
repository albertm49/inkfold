import { describe, expect, it } from "vitest";
import { parseSlides, slidesMarkdown, readCfg } from "../slides";

const SRC = `# Quire Notes

Un plec de fulls escrits

::: notes
Bon dia a tothom.
:::

---

<!-- layout: two -->
<!-- bg: #47705F -->

## Per què?

- Tot en local
- Markdown

::: col
![logo](adjunts/logo.png)
:::

::: box x=10 y=70.25 w=30 h=12
Una caixa **lliure**
:::

---

## Codi

\`\`\`
---
:::
\`\`\`
`;

describe("presentacions", () => {
  it("llegeix diapositives, dissenys, columnes, caixes i notes", () => {
    const s = parseSlides(SRC);
    expect(s).toHaveLength(3);
    expect(s[0]).toMatchObject({ layout: "title", title: "Quire Notes", body: "Un plec de fulls escrits", notes: "Bon dia a tothom." });
    expect(s[1]).toMatchObject({ layout: "two", bg: "#47705F", title: "Per què?", body: "- Tot en local\n- Markdown", body2: "![logo](adjunts/logo.png)" });
    expect(s[1].boxes[0]).toMatchObject({ x: 10, y: 70.25, w: 30, h: 12, md: "Una caixa **lliure**" });
    expect(s[2].layout).toBe("content");
    expect(s[2].body).toContain("---\n:::");
  });

  it("torna el mateix en desar i tornar a llegir", () => {
    const a = parseSlides(SRC);
    const md = slidesMarkdown(a);
    const b = parseSlides(md);
    const strip = (x: typeof a) => x.map(({ id: _i, boxes, ...r }) => ({ ...r, boxes: boxes.map(({ id: _j, ...bx }) => bx) }));
    expect(strip(b)).toEqual(strip(a).map((s, i) => (i === 1 ? { ...s, boxes: s.boxes.map((bx) => ({ ...bx, y: 70.3 })) } : s)));
    expect(slidesMarkdown(b)).toBe(md);
  });

  it("un --- dins del cos no parteix la diapositiva", () => {
    const s = parseSlides("## A");
    s[0].body = "un\n\n---\n\ndos";
    expect(parseSlides(slidesMarkdown(s))).toHaveLength(1);
  });

  it("un document buit té una portada", () => {
    expect(parseSlides("")).toHaveLength(1);
    expect(readCfg({ theme: "nit", ratio: "4:3", transition: "fade" })).toEqual({ theme: "nit", ratio: "4:3", transition: "fade" });
    expect(readCfg(null)).toEqual({ theme: "paper", ratio: "16:9", transition: "none" });
  });
});

import { restoreStructure } from "../slides";
describe("desfer canvis d'estructura", () => {
  it("torna l'ordre i els dissenys però conserva el text escrit després", () => {
    const a = parseSlides("# A\n\n---\n\n## B\n\n::: box x=1 y=1 w=10 h=10\ncaixa\n:::");
    const snap = a.map((s) => ({ ...s }));
    // Canvi d'estructura: s'inverteix l'ordre, la B passa a dues columnes i la caixa es mou.
    let cur = [{ ...a[1], layout: "two" as const, boxes: [{ ...a[1].boxes[0], x: 50 }] }, a[0]];
    // Després s'escriu text.
    cur = cur.map((s) => ({ ...s, body: s.body + " nou", boxes: s.boxes.map((b) => ({ ...b, md: "caixa nova" })) }));
    const r = restoreStructure(snap, cur);
    expect(r.map((s) => s.title)).toEqual(["A", "B"]);
    expect(r[1].layout).toBe("content");
    expect(r[1].boxes[0]).toMatchObject({ x: 1, md: "caixa nova" });
    expect(r[1].body).toBe(" nou");
  });
});

describe("blocs dins de caixes", () => {
  it("una caixa amb text centrat o un ::: solt no s'empassa les diapositives de després", () => {
    const s = parseSlides("## A\n\n---\n\n## B\n\n---\n\n## C");
    s[0].boxes.push({ id: "x", x: 1, y: 1, w: 10, h: 10, md: "::: align=center\nCentrat\n:::" });
    s[1].body2 = "un\n:::\ndos";
    s[1].layout = "two";
    s[2].boxes.push({ id: "y", x: 1, y: 1, w: 10, h: 10, md: "::: align=right\nsense tancar" });
    const r = parseSlides(slidesMarkdown(s));
    expect(r.map((x) => x.title)).toEqual(["A", "B", "C"]);
    expect(r[0].boxes[0].md).toBe("::: align=center\nCentrat\n:::");
    expect(r[1].body2).toBe("un\n:::\ndos");
    expect(r[2].boxes[0].md).toBe("::: align=right\nsense tancar\n:::");
  });
});

import { withContext } from "../langtool";
describe("LanguageTool: context dels canvis", () => {
  it("amplia l'error amb les paraules del costat", () => {
    expect(withContext("Avui fa molt calor a casa.", 13, 5, "calor")).toEqual({ original: "molt calor a", replacement: "molt calor a" });
    expect(withContext("Hola, com estas?", 10, 5, "estàs")).toEqual({ original: "com estas?", replacement: "com estàs?" });
    expect(withContext("u\ndos", 2, 3, "Dos")).toEqual({ original: "dos", replacement: "Dos" });
  });
});

describe("text llegible sobre fons propis", () => {
  it("tria el color del text pel contrast i arregla els fons de to mitjà", async () => {
    const { inkFor, readableBg, contrast, themeOf } = await import("../slides");
    const nit = themeOf("nit");
    // Blau de to mitjà: abans sortia text fosc, que no es llegia.
    expect(contrast(inkFor(nit, "#5F7896").fg, "#5F7896")).toBeGreaterThan(4);
    for (const bg of ["#5F7896", "#808080", "#B5673A", "#47705F", "#E8C77A"]) {
      const fixed = readableBg(bg);
      expect(contrast(inkFor(nit, fixed).fg, fixed), bg).toBeGreaterThanOrEqual(4.5);
      expect(contrast(inkFor(themeOf("paper"), fixed).fg, fixed), bg).toBeGreaterThanOrEqual(4.5);
    }
    expect(readableBg("#1E2225")).toBe("#1E2225");
  });
});
