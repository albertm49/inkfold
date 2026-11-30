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
const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b, "ca")));
writeFileSync(new URL("./es.json", import.meta.url), JSON.stringify(sorted(es), null, 1) + "\n");
writeFileSync(new URL("./en.json", import.meta.url), JSON.stringify(sorted(en), null, 1) + "\n");
console.log(`es: ${Object.keys(es).length} · en: ${Object.keys(en).length}`);
