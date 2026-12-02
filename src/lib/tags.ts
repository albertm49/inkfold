// Etiquetes de tota la biblioteca: llista amb quants documents en fan servir cadascuna, i canviar-ne el nom o
// treure-la a tots els documents alhora (al frontmatter `tags:` i a les `#etiquetes` escrites al text).
import { api } from "./api";
import { parseDoc, serializeDoc } from "./doc";
import type { LinkDoc, LinkIndex } from "./links";
import { findTags } from "../editor/tag";

export type TagInfo = { name: string; docs: LinkDoc[] };

export function tagList(idx: LinkIndex | null): TagInfo[] {
  const m = new Map<string, TagInfo>();
  for (const d of idx?.docs ?? []) {
    for (const tg of d.tags) {
      const k = tg.toLowerCase();
      const e = m.get(k) ?? { name: tg, docs: [] };
      e.docs.push(d);
      m.set(k, e);
    }
  }
  return [...m.values()].sort((a, b) => b.docs.length - a.docs.length || a.name.localeCompare(b.name));
}

/** Un nom d'etiqueta vàlid (com els que es reconeixen dins del text). */
export const validTag = (s: string) => /^\p{L}[\p{L}\p{N}_/-]*$/u.test(s) && !/[-/]$/.test(s);

/** Canvia `#old` per `#neu` (o el treu, si `neu` és null) en el cos d'un document, fora del codi. */
export function retagBody(body: string, old: string, neu: string | null): string {
  const lines = body.split("\n");
  let fence = false;
  return lines
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        fence = !fence;
        return line;
      }
      if (fence) return line;
      // Trossos de codi en línia: no es toquen.
      return line
        .split(/(`[^`]*`)/)
        .map((part) => {
          if (part.startsWith("`")) return part;
          let out = "";
          let last = 0;
          for (const f of findTags(part)) {
            if (f.tag.toLowerCase() !== old.toLowerCase()) continue;
            out += part.slice(last, f.from) + (neu == null ? f.tag : "#" + neu);
            last = f.to;
          }
          return out + part.slice(last);
        })
        .join("");
    })
    .join("\n");
}

/** Aplica el canvi a tots els documents que tenen l'etiqueta. Torna quants n'ha canviat. */
export async function retagLibrary(docs: LinkDoc[], old: string, neu: string | null): Promise<number> {
  let n = 0;
  for (const d of docs) {
    const src = await api.read(d.path);
    const { front, body } = parseDoc(src);
    const raw: unknown = front.tags;
    const tags: string[] = Array.isArray(raw) ? raw.map(String) : typeof raw === "string" ? raw.split(",").map((x) => x.trim()).filter(Boolean) : [];
    const had = tags.some((x) => x.replace(/^#/, "").toLowerCase() === old.toLowerCase());
    let nextTags = tags.filter((x) => x.replace(/^#/, "").toLowerCase() !== old.toLowerCase());
    if (had && neu != null && !nextTags.some((x) => x.toLowerCase() === neu.toLowerCase())) nextTags = [...nextTags, neu];
    const nextBody = retagBody(body, old, neu);
    if (!had && nextBody === body) continue;
    await api.write(d.path, serializeDoc(had ? { ...front, tags: nextTags } : front, nextBody));
    n++;
  }
  return n;
}
