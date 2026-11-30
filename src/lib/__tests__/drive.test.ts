import { describe, expect, it } from "vitest";
import { isSynced, planSync } from "../drive";

describe("Google Drive", () => {
  it("quins fitxers se sincronitzen", () => {
    expect(isSynced("Doc.md")).toBe(true);
    expect(isSynced("A/adjunts/foto.png")).toBe(true);
    expect(isSynced("A/Treball.docx")).toBe(true);
    expect(isSynced("A/foto.png")).toBe(false);
    expect(isSynced("A/adjunts/.foto.png.inkfold-tmp")).toBe(false);
    expect(isSynced(".inkfold/drive.json")).toBe(false);
  });
  it("decideix què pujar, baixar o esborrar", () => {
    const M = (o: Record<string, string>) => new Map(Object.entries(o));
    const plan = planSync(
      M({ igual: "1", local: "2", remot: "1", conflicte: "5", nouLocal: "9", esborratRemot: "1", esborratRemotCanviat: "3" }),
      M({ igual: "1", local: "1", remot: "2", conflicte: "6", nouRemot: "8", esborratLocal: "1", esborratLocalCanviat: "4" }),
      M({ igual: "1", local: "1", remot: "1", conflicte: "1", esborratRemot: "1", esborratRemotCanviat: "1", esborratLocal: "1", esborratLocalCanviat: "1" }),
    );
    const k = Object.fromEntries(plan.map((a) => [a.path, a.kind]));
    expect(k).toEqual({ igual: "same", local: "upload", remot: "download", conflicte: "conflict", nouLocal: "upload", nouRemot: "download", esborratRemot: "trashLocal", esborratRemotCanviat: "upload", esborratLocal: "trashRemote", esborratLocalCanviat: "download" });
  });
});
