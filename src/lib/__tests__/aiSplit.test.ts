import { describe, expect, it } from "vitest";
import { splitForReview } from "../ai";

describe("Revisió a trossos", () => {
  it("un text curt va sencer", () => {
    expect(splitForReview("Hola, món.")).toEqual(["Hola, món."]);
  });
  it("un text llarg es parteix entre paràgrafs sense perdre ni canviar res", () => {
    const paras = Array.from({ length: 30 }, (_, i) => `Paràgraf ${i}. ` + "Text de prova amb unes quantes paraules. ".repeat(8));
    const text = paras.join("\n\n");
    const parts = splitForReview(text, 1200);
    expect(parts.length).toBeGreaterThan(3);
    expect(parts.join("")).toBe(text);
    for (const p of parts) expect(p.length).toBeLessThan(1200 + 400);
  });
  it("un paràgraf enorme es parteix entre frases", () => {
    const text = "Una frase ben normal i corrent.  Una altra!\n".repeat(100).trim();
    const parts = splitForReview(text, 1000);
    expect(parts.length).toBeGreaterThan(4);
    expect(parts.join("")).toBe(text);
  });
});
