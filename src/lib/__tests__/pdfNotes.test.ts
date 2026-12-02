// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { mergeRects, notesPathFor, readHighlights } from "../../components/PdfView";

describe("Subratllats de PDF", () => {
  it("ajunta els trossos d'una mateixa línia i deixa les línies separades", () => {
    const r = mergeRects([
      [0.1, 0.2, 0.2, 0.02],
      [0.3, 0.2, 0.2, 0.02],
      [0.1, 0.23, 0.5, 0.02],
    ]);
    expect(r).toEqual([
      [0.1, 0.2, 0.4, 0.02],
      [0.1, 0.23, 0.5, 0.02],
    ]);
  });
  it("llegeix els subratllats del frontmatter i descarta els mal escrits", () => {
    const h = readHighlights([{ id: "a", page: 2, text: "x", color: "#ffe58a", rects: [[0, 0, 0.5, 0.1]] }, { page: 0, rects: [[0, 0, 1, 1]] }, { page: 1, rects: [["a", 0, 1, 1]] }, "brossa"]);
    expect(h).toEqual([{ id: "a", page: 2, text: "x", color: "#ffe58a", rects: [[0, 0, 0.5, 0.1]] }]);
  });
  it("les notes van al costat del PDF", () => {
    expect(notesPathFor("Lectures/Article.pdf")).toBe("Lectures/Notes de Article.md");
    expect(notesPathFor("Article.PDF")).toBe("Notes de Article.md");
  });
});
