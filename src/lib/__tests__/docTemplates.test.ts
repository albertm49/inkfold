// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { docTemplates, templateBody } from "../docTemplates";
import { freeImageOf, parseFreeAttrs } from "../../editor/freebox";
import { readPage } from "../page";

describe("Plantilles de document", () => {
  it("cada plantilla té formes vàlides i un estil de pàgina que es llegeix", () => {
    for (const tp of docTemplates()) {
      const body = templateBody(tp);
      const blocks = [...body.matchAll(/^::: free ([^\n]*)\n([\s\S]*?)\n:::$/gm)];
      expect(blocks.length, tp.id).toBe(tp.boxes.length);
      for (const [, attrs, text] of blocks) {
        const a = parseFreeAttrs(attrs);
        expect(a.shape, `${tp.id}: ${attrs}`).not.toBe("");
        expect(freeImageOf(text)).toBeNull();
      }
      const cfg = readPage(tp.page);
      expect(cfg.tpl).toBe("Personalitzada");
    }
  });
  it("les portades amaguen el títol del document i el currículum el manté", () => {
    const by = Object.fromEntries(docTemplates().map((x) => [x.id, readPage(x.page)]));
    expect(by.tfg.showTitle).toBe(false);
    expect(by.portada.showTitle).toBe(false);
    expect(by.cv.showTitle).toBe(true);
    expect(by.cv.m.l).toBe(80);
  });
});
