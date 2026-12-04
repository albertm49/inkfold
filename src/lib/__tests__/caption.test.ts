// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { Caption, CaptionList, CrossRef, captionEntries, captionNumbers, labelFrom } from "../../editor/caption";

const load = (md: string) => {
  const e = new Editor({ extensions: [StarterKit, Caption, CrossRef, CaptionList, Markdown] });
  e.commands.setContent(md, { contentType: "markdown" });
  return e;
};

describe("Peus de figura i referències", () => {
  const md = "Com mostra @fig:arquitectura, i també @tbl:costos.\n\n::: caption fig=arquitectura\nArquitectura **del** sistema\n:::\n\n::: caption tbl=costos\nCostos del projecte\n:::\n\n::: caption fig=flux\nFlux d'usuari\n:::\n\n::: figures\n:::";
  it("es llegeixen, es numeren per tipus i es desen igual", () => {
    const e = load(md);
    const caps = captionEntries(e.state.doc);
    expect(caps.map((c) => `${c.kind}${c.num}:${c.label}`)).toEqual(["fig1:arquitectura", "tbl1:costos", "fig2:flux"]);
    expect(captionNumbers(e.state.doc).get("fig:flux")?.num).toBe(2);
    const out = e.getMarkdown();
    expect(out).toContain("Com mostra @fig:arquitectura, i també @tbl:costos.");
    expect(out).toContain("::: caption fig=arquitectura\nArquitectura **del** sistema\n:::");
    expect(out).toContain("::: figures\n:::");
    const again = load(out);
    expect(again.getMarkdown()).toBe(out);
    e.destroy();
    again.destroy();
  });
  it("una adreça de correu o una cita no són referències", () => {
    const e = load("Escriu a nom@fig.cat i cita [@ferrer2020].");
    expect(JSON.stringify(e.getJSON())).not.toContain("xref");
    e.destroy();
  });
  it("les etiquetes noves surten del text i no es repeteixen", () => {
    expect(labelFrom("Arquitectura del sistema", new Set())).toBe("arquitectura-del-sistema");
    expect(labelFrom("Figura", new Set(["figura"]))).toBe("figura-2");
  });
});
