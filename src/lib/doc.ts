// Format dels documents: Markdown amb metadades YAML al principi (frontmatter).
// Es conserven les claus que no coneixem, perquè un fitxer editat amb Obsidian
// o a mà no perdi res en passar per Quire Notes.
import YAML from "yaml";

export const STATUSES = ["idea", "esborrany", "en curs", "revisat", "tancat"] as const;
export type Front = { title?: string; status?: string; tags?: string[]; created?: string; updated?: string; [k: string]: unknown };
export type ParsedDoc = { front: Front; body: string };

export function parseDoc(src: string): ParsedDoc {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(src);
  if (!m) return { front: {}, body: src };
  let front: Front = {};
  try {
    const y = YAML.parse(m[1]);
    if (y && typeof y === "object" && !Array.isArray(y)) front = y as Front;
  } catch {
    // Frontmatter mal format: el deixem dins del cos perquè no es perdi.
    return { front: {}, body: src };
  }
  if (front.tags != null && !Array.isArray(front.tags)) front.tags = String(front.tags).split(/[,\s]+/).filter(Boolean);
  return { front, body: src.slice(m[0].length).replace(/^\r?\n/, "") };
}

export function serializeDoc(front: Front, body: string): string {
  const clean: Front = {};
  for (const [k, v] of Object.entries(front)) {
    if (v === undefined || (Array.isArray(v) && v.length === 0 && k !== "tags")) continue;
    clean[k] = v;
  }
  const y = Object.keys(clean).length ? YAML.stringify(clean, { lineWidth: 0 }).trimEnd() : "";
  const b = body.replace(/\s+$/, "") + "\n";
  return y ? `---\n${y}\n---\n\n${b}` : b;
}

export const nowIso = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function newDocContent(title: string, body = "", extra: Partial<Front> = {}) {
  const t = nowIso();
  return serializeDoc({ title, status: "idea", tags: [], created: t, updated: t, ...extra }, body);
}

/** Títol visible: el del frontmatter o, si no n'hi ha, el nom del fitxer. */
export function titleFromPath(path: string) {
  return (path.split("/").pop() || "").replace(/\.md$/i, "");
}
export function folderOf(path: string) {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

/** Plega accents i majúscules caràcter a caràcter sense canviar la llargada del text
 *  (mateixa regla que el backend), perquè les posicions trobades valguin per a l'original. */
export function fold(s: string, accents: boolean, caseSensitive: boolean) {
  let o = "";
  for (const ch of s) {
    let c = ch;
    if (!caseSensitive) {
      const l = ch.toLowerCase();
      if (l.length === ch.length) c = l;
    }
    if (accents) {
      const d = c.normalize("NFD").replace(/[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]/g, "");
      if (d.length === c.length) c = d;
    }
    o += c;
  }
  return o;
}
