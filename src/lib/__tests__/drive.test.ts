import { describe, expect, it } from "vitest";
import { md5, planSync } from "../drive";

describe("Google Drive", () => {
  it("MD5 igual que el de Drive", () => {
    expect(md5("")).toBe("d41d8cd98f00b204e9800998ecf8427e");
    expect(md5("The quick brown fox jumps over the lazy dog")).toBe("9e107d9d372bb6826bd81d3542a419d6");
    expect(md5("col·laboració àèéíòóú")).toBe("cca5b6587e625e7d451d08f937259a41");
    expect(md5("a".repeat(1000))).toBe("cabe45dcc9ae5b66ba86600cca6b8ba8");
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
