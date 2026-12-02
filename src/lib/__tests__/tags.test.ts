import { describe, expect, it } from "vitest";
import { retagBody, validTag } from "../tags";
import { findTags } from "../../editor/tag";
import { mergeTags } from "../links";

describe("Etiquetes", () => {
  it("troba les etiquetes del text com el Rust", () => {
    expect(findTags("Avui #reunió amb #Projecte-X, color #fff i http://x.cat/#part (#idea).").map((f) => f.tag)).toEqual(["reunió", "Projecte-X", "idea"]);
  });
  it("canvia el nom d'una etiqueta al text sense tocar el codi ni altres etiquetes", () => {
    const body = "Idea #Reunio i #reunions.\n`#reunio` no.\n```\n#reunio\n```\n#reunio al final";
    expect(retagBody(body, "reunio", "trobada")).toBe("Idea #trobada i #reunions.\n`#reunio` no.\n```\n#reunio\n```\n#trobada al final");
    expect(retagBody("Una #idea bona", "idea", null)).toBe("Una idea bona");
  });
  it("valida noms i ajunta llistes sense repetir", () => {
    expect(validTag("projecte/tfg")).toBe(true);
    expect(validTag("2026")).toBe(false);
    expect(validTag("a b")).toBe(false);
    expect(mergeTags(["Idea", "tfg"], ["idea", "nou"])).toEqual(["Idea", "tfg", "nou"]);
  });
});
