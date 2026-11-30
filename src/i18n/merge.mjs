// Ajunta les traduccions de src/i18n/parts/*.json ({ "text català": { "es": "…", "en": "…" } })
// a es.json i en.json. Ús: node src/i18n/merge.mjs
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
const dir = new URL("./parts/", import.meta.url);
const es = {};
const en = {};
for (const f of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
  const part = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
  for (const [ca, tr] of Object.entries(part)) {
    if (tr.es) es[ca] = tr.es;
    if (tr.en) en[ca] = tr.en;
  }
}
// Anglès amb una sola ortografia (la nord-americana), encara que cada part l'hagi escrit d'una manera.
const US = [[/\bcolour/g, "color"], [/\bColour/g, "Color"], [/\bcentre/g, "center"], [/\bCentre/g, "Center"], [/\bcentred\b/g, "centered"], [/is(e|es|ed|ing|ation)\b/g, (m, x) => m], [/\b(summar|organ|recogn|custom|optim|real|minim|maxim|normal)is(e|es|ed|ing)\b/g, "$1iz$2"], [/\bbehaviour/g, "behavior"], [/\bfavourite/g, "favorite"], [/\bgrey/g, "gray"], [/\bGrey/g, "Gray"]];
for (const k of Object.keys(en)) for (const [re, to] of US) en[k] = en[k].replace(re, to);
const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b, "ca")));
writeFileSync(new URL("./es.json", import.meta.url), JSON.stringify(sorted(es), null, 1) + "\n");
writeFileSync(new URL("./en.json", import.meta.url), JSON.stringify(sorted(en), null, 1) + "\n");
console.log(`es: ${Object.keys(es).length} · en: ${Object.keys(en).length}`);
