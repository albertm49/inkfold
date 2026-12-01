// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { loadContent } from "../../editor/loadContent";

describe("obrir un document", () => {
  it("Cmd+Z no desfà la càrrega: ni buida el document ni hi torna a posar l'anterior", () => {
    const e = new Editor({ extensions: [StarterKit, Markdown] });
    loadContent(e, "# Primer\n\nText del primer.");
    loadContent(e, "# Segon\n\nText del segon.");
    e.commands.insertContent(" afegit");
    for (let i = 0; i < 6; i++) e.commands.undo();
    expect(e.getText()).toContain("Text del segon.");
    expect(e.getText()).not.toContain("afegit");
    expect(e.getText()).not.toContain("primer");
    e.destroy();
  });
});
