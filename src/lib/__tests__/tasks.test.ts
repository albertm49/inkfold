// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { describe, expect, it } from "vitest";
import { dayTemplate, monthGrid } from "../diary";
import { parseDoc } from "../doc";

const load = (md: string) => {
  const e = new Editor({ extensions: [StarterKit, TaskList, TaskItem.configure({ nested: true }), Markdown] });
  e.commands.setContent(md, { contentType: "markdown" });
  return e;
};

describe("Llistes de tasques i diari", () => {
  it("una llista de tasques es llegeix i es desa igual", () => {
    const e = load("- [ ] Comprar pa\n- [x] Enviar el TFG");
    const list = e.state.doc.child(0);
    expect(list.type.name).toBe("taskList");
    expect(list.child(1).attrs.checked).toBe(true);
    const out = e.getMarkdown();
    expect(out).toContain("- [ ] Comprar pa");
    expect(out).toContain("- [x] Enviar el TFG");
    e.destroy();
  });
  it("la plantilla del dia porta la data i una tasca", () => {
    const { front, body } = parseDoc(dayTemplate("2026-12-02"));
    expect(front.diari).toBe("2026-12-02");
    expect(body).toContain("- [ ] ");
    const e = load(body);
    expect(e.state.doc.toJSON().content.some((n: { type: string }) => n.type === "taskList")).toBe(true);
    e.destroy();
  });
  it("el calendari comença en dilluns", () => {
    const g = monthGrid(2026, 11); // desembre de 2026: l'1 és dimarts
    expect(g[0]).toEqual([null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(g.flat().filter(Boolean)).toHaveLength(31);
  });
});
