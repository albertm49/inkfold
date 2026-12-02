// Xarxa de coneixement: resol els enllaços `[[…]]` de la biblioteca a documents, i en treu
// els backlinks, els documents sense enllaços i el graf. El backend dona, per a cada document,
// el frontmatter en brut i els enllaços amb la línia on són (src-tauri/src/links.rs).
import YAML from "yaml";
import { folderOf, titleFromPath } from "./doc";

export type RawLink = { target: string; label: string | null; line: number; context: string };
export type RawDoc = { path: string; front: string; links: RawLink[]; tags?: string[]; modified: number; words: number };

export type LinkDoc = {
  path: string;
  /** Nom del fitxer sense `.md`. */
  name: string;
  title: string;
  folder: string;
  /** Totes les etiquetes: les del frontmatter i les escrites al text (`#idea`). */
  tags: string[];
  /** Només les del frontmatter (`tags:`). */
  fmTags: string[];
  aliases: string[];
  props: Record<string, unknown>;
  links: RawLink[];
  modified: number;
  words: number;
};

/** Un enllaç ja resolt: `to` és la ruta del document, o null si encara no existeix. */
export type Edge = { from: string; to: string | null; target: string; link: RawLink };

export type LinkIndex = {
  docs: LinkDoc[];
  byPath: Map<string, LinkDoc>;
  edges: Edge[];
  resolve: (target: string, from?: string) => string | null;
  backlinks: (path: string) => Edge[];
  outgoing: (path: string) => Edge[];
};

/** Majúscules i accents fora, per comparar noms. */
export const foldName = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

/** «Nom#Apartat» → «Nom». */
export const linkName = (target: string) => target.split("#")[0].trim();

function readFront(src: string): Record<string, unknown> {
  if (!src.trim()) return {};
  try {
    const y = YAML.parse(src);
    return y && typeof y === "object" && !Array.isArray(y) ? (y as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : typeof v === "string" && v.trim() ? v.split(/[,]+/).map((x) => x.trim()).filter(Boolean) : [];

/** Ajunta llistes d'etiquetes sense repetir-ne (sense distingir majúscules); es queda la primera grafia. */
export function mergeTags(...lists: string[][]): string[] {
  const seen = new Map<string, string>();
  for (const l of lists) for (const tg of l) if (tg && !seen.has(tg.toLowerCase())) seen.set(tg.toLowerCase(), tg);
  return [...seen.values()];
}

export function buildIndex(raw: RawDoc[]): LinkIndex {
  const docs: LinkDoc[] = raw.map((r) => {
    const props = readFront(r.front);
    const name = titleFromPath(r.path);
    return {
      path: r.path,
      name,
      title: typeof props.title === "string" && props.title.trim() ? props.title.trim() : name,
      folder: folderOf(r.path),
      fmTags: strList(props.tags).map((t) => t.replace(/^#/, "")),
      tags: mergeTags(strList(props.tags).map((t) => t.replace(/^#/, "")), r.tags ?? []),
      aliases: strList(props.aliases ?? props.alias),
      props,
      links: r.links,
      modified: r.modified,
      words: r.words,
    };
  });
  const byPath = new Map(docs.map((d) => [d.path, d]));
  const byName = new Map<string, LinkDoc[]>();
  const byTitle = new Map<string, LinkDoc[]>();
  const add = (m: Map<string, LinkDoc[]>, k: string, d: LinkDoc) => {
    if (!k) return;
    const l = m.get(k);
    if (l) l.push(d);
    else m.set(k, [d]);
  };
  for (const d of docs) {
    add(byName, foldName(d.name), d);
    add(byTitle, foldName(d.title), d);
    for (const a of d.aliases) add(byTitle, foldName(a), d);
  }
  /** Si n'hi ha més d'un, el de la mateixa carpeta; si no, el de la ruta més curta. */
  const pick = (l: LinkDoc[] | undefined, from?: string) => {
    if (!l?.length) return null;
    if (l.length === 1) return l[0].path;
    const f = from ? folderOf(from) : null;
    return (l.find((d) => d.folder === f) ?? [...l].sort((a, b) => a.path.length - b.path.length)[0]).path;
  };
  const cache = new Map<string, string | null>();
  const resolve = (target: string, from?: string) => {
    const t = linkName(target).replace(/\.md$/i, "");
    if (!t) return null;
    const key = `${from ? folderOf(from) : ""}\u0000${t}`;
    if (cache.has(key)) return cache.get(key)!;
    let r: string | null = null;
    if (t.includes("/")) {
      const ft = foldName(t);
      const hit = docs.filter((d) => {
        const p = foldName(d.path.replace(/\.md$/i, ""));
        return p === ft || p.endsWith("/" + ft);
      });
      r = pick(hit, from);
      if (!r) r = pick(byName.get(foldName(t.split("/").pop()!)), from);
    } else r = pick(byName.get(foldName(t)), from) ?? pick(byTitle.get(foldName(t)), from);
    cache.set(key, r);
    return r;
  };
  const edges: Edge[] = [];
  for (const d of docs) for (const l of d.links) edges.push({ from: d.path, to: resolve(l.target, d.path), target: linkName(l.target), link: l });
  const back = new Map<string, Edge[]>();
  const out = new Map<string, Edge[]>();
  for (const e of edges) {
    if (e.to) back.set(e.to, [...(back.get(e.to) ?? []), e]);
    out.set(e.from, [...(out.get(e.from) ?? []), e]);
  }
  return { docs, byPath, edges, resolve, backlinks: (p) => (back.get(p) ?? []).filter((e) => e.from !== p), outgoing: (p) => out.get(p) ?? [] };
}

/** El context d'un enllaç, net de Markdown (els enllaços es mostren amb el text que es veu). */
export function cleanContext(s: string) {
  return s
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, (_m, t: string) => linkName(t) || t)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/\{[=>~+-]{2}|[=<~+-]{2}\}/g, "")
    .replace(/^\s*(#{1,6}|[-*+]|\d+[.)]|>)\s+/, "")
    .replace(/[*_`]{1,3}/g, "")
    .trim();
}

/* ---------- Graf ---------- */

export type GNode = { id: string; label: string; folder: string; tags: string[]; ghost: boolean; degree: number };
export type GLink = { a: string; b: string };

export type GraphFilter = {
  /** Mostra també els enllaços a documents que encara no existeixen. */
  ghosts: boolean;
  /** Mostra els documents sense cap enllaç. */
  orphans: boolean;
  /** Només aquesta carpeta (i les de dins); buit = tota la biblioteca. */
  folder: string;
  /** Només els documents amb aquesta etiqueta; buit = tots. */
  tag: string;
  /** Graf local: només els veïns d'aquest document fins a `depth` salts. */
  center?: string | null;
  depth?: number;
};

export function graphData(idx: LinkIndex, f: GraphFilter): { nodes: GNode[]; links: GLink[] } {
  const inFolder = (p: string) => !f.folder || p === f.folder || p.startsWith(f.folder + "/");
  let docs = idx.docs.filter((d) => inFolder(d.path) && (!f.tag || d.tags.includes(f.tag)));
  const ids = new Set(docs.map((d) => d.path));
  const seen = new Set<string>();
  const links: GLink[] = [];
  const ghosts = new Map<string, string>();
  for (const e of idx.edges) {
    if (!ids.has(e.from)) continue;
    let to = e.to;
    if (to && !ids.has(to)) continue;
    if (!to) {
      if (!f.ghosts) continue;
      const g = "?" + foldName(e.target);
      if (!ghosts.has(g)) ghosts.set(g, e.target);
      to = g;
    }
    if (to === e.from) continue;
    const k = e.from < to ? `${e.from}\u0000${to}` : `${to}\u0000${e.from}`;
    if (seen.has(k)) continue;
    seen.add(k);
    links.push({ a: e.from, b: to });
  }
  const deg = new Map<string, number>();
  for (const l of links) {
    deg.set(l.a, (deg.get(l.a) ?? 0) + 1);
    deg.set(l.b, (deg.get(l.b) ?? 0) + 1);
  }
  let nodes: GNode[] = [
    ...docs.map((d) => ({ id: d.path, label: d.title, folder: d.folder, tags: d.tags, ghost: false, degree: deg.get(d.path) ?? 0 })),
    ...[...ghosts].map(([id, label]) => ({ id, label, folder: "", tags: [], ghost: true, degree: deg.get(id) ?? 0 })),
  ];
  if (f.center) {
    // Graf local: veïns fins a `depth` salts.
    const adj = new Map<string, string[]>();
    for (const l of links) {
      adj.set(l.a, [...(adj.get(l.a) ?? []), l.b]);
      adj.set(l.b, [...(adj.get(l.b) ?? []), l.a]);
    }
    const keep = new Set([f.center]);
    let front = [f.center];
    for (let i = 0; i < (f.depth ?? 1); i++) {
      const next: string[] = [];
      for (const n of front) for (const m of adj.get(n) ?? []) if (!keep.has(m)) (keep.add(m), next.push(m));
      front = next;
    }
    nodes = nodes.filter((n) => keep.has(n.id));
    docs = docs.filter((d) => keep.has(d.path));
    return { nodes, links: links.filter((l) => keep.has(l.a) && keep.has(l.b)) };
  }
  if (!f.orphans) nodes = nodes.filter((n) => n.degree > 0);
  return { nodes, links };
}
