import { describe, expect, it } from "vitest";
import { parseSlides, slidesMarkdown, readCfg } from "../slides";

const SRC = `# Inkfold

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
    expect(s[0]).toMatchObject({ layout: "title", title: "Inkfold", body: "Un plec de fulls escrits", notes: "Bon dia a tothom." });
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
    expect(readCfg({ theme: "nit", ratio: "4:3" })).toEqual({ theme: "nit", ratio: "4:3" });
    expect(readCfg(null)).toEqual({ theme: "paper", ratio: "16:9" });
  });
});
