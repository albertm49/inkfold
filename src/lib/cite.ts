// Fonts bibliogràfiques i format de les cites. Les fonts viuen al frontmatter del document
// (`references:`), en el format CSL que entén Pandoc, i les cites al text són les de Pandoc:
//   text [@ferrer2020, p. 23] i més text [@puig2019; @soler2021].
// Aquí només hi ha funcions pures: llegir les fonts (tolerant el que s'hagi escrit a mà),
// formatar-les en estil autor-any (APA, en català) o numèric, i crear claus noves.

export type CiteStyle = "apa" | "num";
export const CITE_STYLES: Record<CiteStyle, string> = { apa: "Autor i any (APA)", num: "Numèric [1]" };

export type RefType = "book" | "article-journal" | "chapter" | "webpage" | "report" | "thesis" | "document";
export const REF_TYPES: Record<RefType, string> = {
  book: "Llibre",
  "article-journal": "Article de revista",
  chapter: "Capítol de llibre",
  webpage: "Pàgina web",
  report: "Informe",
  thesis: "Tesi o treball acadèmic",
  document: "Altres",
};

export type Name = { family?: string; given?: string; literal?: string };
/** Una font, ja normalitzada per mostrar-la. `raw` és l'objecte original del frontmatter (es conserva sencer). */
export type Ref = {
  id: string;
  type: RefType;
  author: Name[];
  year?: number;
  title: string;
  publisher?: string;
  place?: string;
  container?: string;
  volume?: string;
  issue?: string;
  page?: string;
  url?: string;
  doi?: string;
  raw: Record<string, unknown>;
};
export type CiteItem = { id: string; locator?: string };

const s = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

/** «Ferrer, Laia», «Laia Ferrer» o {family, given}. */
export function parseName(v: unknown): Name | null {
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const n: Name = { family: s(o.family) || undefined, given: s(o.given) || undefined, literal: s(o.literal) || undefined };
    return n.family || n.literal ? n : null;
  }
  const t = s(v);
  if (!t) return null;
  if (t.includes(",")) {
    const [family, ...rest] = t.split(",");
    return { family: family.trim(), given: rest.join(",").trim() || undefined };
  }
  const parts = t.split(/\s+/);
  if (parts.length === 1) return { family: t };
  return { family: parts.pop()!, given: parts.join(" ") };
}

function yearOf(v: unknown): number | undefined {
  if (typeof v === "number") return v;
  if (typeof v === "string") {
    const m = /\d{4}/.exec(v);
    return m ? +m[0] : undefined;
  }
  if (v && typeof v === "object") {
    const dp = (v as Record<string, unknown>)["date-parts"];
    if (Array.isArray(dp) && Array.isArray(dp[0]) && dp[0][0] != null) return yearOf(dp[0][0]);
    return yearOf((v as Record<string, unknown>).literal ?? (v as Record<string, unknown>).raw);
  }
  return undefined;
}

const TYPE_ALIASES: Record<string, RefType> = { article: "article-journal", "article-magazine": "article-journal", "article-newspaper": "article-journal", "post-weblog": "webpage", "paper-conference": "chapter" };

/** Llegeix `references:` del frontmatter. Les entrades sense `id` es descarten. */
export function readRefs(raw: unknown): Ref[] {
  if (!Array.isArray(raw)) return [];
  const out: Ref[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    if (!r || typeof r !== "object" || Array.isArray(r)) continue;
    const o = r as Record<string, unknown>;
    const id = s(o.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const t = s(o.type);
    const type = (t in REF_TYPES ? t : TYPE_ALIASES[t] ?? "document") as RefType;
    const authors = Array.isArray(o.author) ? o.author : o.author != null ? [o.author] : [];
    out.push({
      id,
      type,
      author: authors.map(parseName).filter((n): n is Name => !!n),
      year: yearOf(o.issued ?? o.year),
      title: s(o.title),
      publisher: s(o.publisher) || undefined,
      place: s(o["publisher-place"]) || undefined,
      container: s(o["container-title"]) || undefined,
      volume: s(o.volume) || undefined,
      issue: s(o.issue) || undefined,
      page: s(o.page) || undefined,
      url: s(o.URL ?? o.url) || undefined,
      doi: s(o.DOI ?? o.doi).replace(/^https?:\/\/(dx\.)?doi\.org\//i, "") || undefined,
      raw: o,
    });
  }
  return out;
}

/** Converteix una font editada al formulari en l'objecte CSL que es desa (conserva les claus que no toca). */
export function toCsl(r: Omit<Ref, "raw"> & { raw?: Record<string, unknown> }): Record<string, unknown> {
  const o: Record<string, unknown> = { ...(r.raw ?? {}) };
  for (const k of ["year", "url", "doi"]) delete o[k];
  const set = (k: string, v: unknown) => {
    if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) delete o[k];
    else o[k] = v;
  };
  set("id", r.id);
  set("type", r.type);
  set("author", r.author.map((n) => (n.literal ? { literal: n.literal } : n.given ? { family: n.family, given: n.given } : { family: n.family })));
  set("issued", r.year ? { "date-parts": [[r.year]] } : undefined);
  set("title", r.title);
  set("container-title", r.container);
  set("publisher", r.publisher);
  set("publisher-place", r.place);
  set("volume", r.volume);
  set("issue", r.issue);
  set("page", r.page);
  set("DOI", r.doi);
  set("URL", r.url);
  // Ordre estable i llegible al YAML.
  const order = ["id", "type", "author", "issued", "title", "container-title", "publisher", "publisher-place", "volume", "issue", "page", "DOI", "URL"];
  const sorted: Record<string, unknown> = {};
  for (const k of order) if (k in o) sorted[k] = o[k];
  for (const k of Object.keys(o)) if (!(k in sorted)) sorted[k] = o[k];
  return sorted;
}

const fold = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Clau nova a partir del primer cognom i l'any («ferrer2020»), sense repetir-ne cap d'existent. */
export function newRefId(r: { author: Name[]; year?: number; title: string }, taken: Iterable<string>): string {
  const used = new Set(taken);
  const who = r.author[0]?.family || r.author[0]?.literal || r.title.split(/\s+/).find((w) => w.length > 3) || "font";
  const base = (fold(who).replace(/[^a-z0-9]+/g, "").slice(0, 20) || "font") + (r.year ?? "");
  if (!used.has(base)) return base;
  for (let i = 0; i < 26; i++) if (!used.has(base + String.fromCharCode(97 + i))) return base + String.fromCharCode(97 + i);
  let n = 2;
  while (used.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/* ---------- Cites al text ---------- */

const CITE_ITEM = /^\s*-?@([\p{L}\p{N}_][\p{L}\p{N}_:.#$%&+?<>~/-]*)\s*(?:,\s*([^;]*?))?\s*$/u;

/** Llegeix el contingut d'una cita Pandoc (`@a, p. 3; @b`). Torna null si no ho és. */
export function parseCite(inner: string): CiteItem[] | null {
  const parts = inner.split(";");
  const out: CiteItem[] = [];
  for (const p of parts) {
    const m = CITE_ITEM.exec(p);
    if (!m) return null;
    // L'id pot acabar amb un signe de puntuació que no en forma part.
    const id = m[1].replace(/[.:]+$/, "");
    out.push(m[2] ? { id, locator: m[2].trim() } : { id });
  }
  return out.length ? out : null;
}

export function citeToMarkdown(items: CiteItem[]): string {
  return `[${items.map((i) => `@${i.id}${i.locator ? `, ${i.locator.replace(/[;\]\n]/g, " ").trim()}` : ""}`).join("; ")}]`;
}

/** «23» → «p. 23», «23-25» → «pp. 23-25»; la resta («cap. 3») es deixa com està. */
export function locatorText(l?: string) {
  const t = (l ?? "").trim();
  if (!t) return "";
  if (/^\d+[a-z]?$/i.test(t)) return `p. ${t}`;
  if (/^\d+\s*[-–]\s*\d+$/.test(t)) return `pp. ${t.replace(/\s*[-–]\s*/, "-")}`;
  return t;
}

const famOf = (n: Name) => n.family || n.literal || "";

/** Autors per a la cita al text: «Ferrer», «Ferrer i Puig», «Ferrer et al.». */
export function authorsShort(r: Ref) {
  const a = r.author;
  if (!a.length) return r.title ? (r.title.length > 40 ? r.title.slice(0, 38).trimEnd() + "…" : r.title) : r.id;
  if (a.length === 1) return famOf(a[0]);
  if (a.length === 2) return `${famOf(a[0])} i ${famOf(a[1])}`;
  return `${famOf(a[0])} et al.`;
}

/** Ordre de les fonts: per ordre de primera cita (numèric) o per autor i any (APA). Torna els ids. */
export function bibOrder(cited: string[], refs: Ref[], style: CiteStyle): string[] {
  const known = new Map(refs.map((r) => [r.id, r]));
  const uniq = [...new Set(cited)].filter((id) => known.has(id));
  if (style === "num") return uniq;
  const key = (id: string) => {
    const r = known.get(id)!;
    return `${fold(r.author.length ? r.author.map(famOf).join(" ") : r.title)} ${r.year ?? 9999}`;
  };
  return uniq.sort((a, b) => key(a).localeCompare(key(b), "ca"));
}

/** Text de la cita al text: «(Ferrer, 2020, p. 23)» o «[1, p. 23]». `num` dona el número de cada font. */
export function citeLabel(items: CiteItem[], refs: Map<string, Ref>, style: CiteStyle, num: Map<string, number>): { text: string; missing: string[] } {
  const missing = items.filter((i) => !refs.has(i.id)).map((i) => i.id);
  if (style === "num") {
    const parts = items.map((i) => {
      const n = num.get(i.id);
      const l = locatorText(i.locator);
      return `${n ?? "?"}${l ? `, ${l}` : ""}`;
    });
    return { text: `[${parts.join("; ")}]`, missing };
  }
  const parts = items.map((i) => {
    const r = refs.get(i.id);
    if (!r) return `${i.id}?`;
    const l = locatorText(i.locator);
    return `${authorsShort(r)}, ${r.year ?? "s. d."}${l ? `, ${l}` : ""}`;
  });
  return { text: `(${parts.join("; ")})`, missing };
}

/* ---------- Entrada de la bibliografia ---------- */

/** Un tros d'una entrada: text normal o en cursiva. */
export type Seg = { t: string; i?: boolean };

const initials = (given?: string) =>
  (given ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((g) => g.split("-").map((p) => (p[0] ? p[0].toUpperCase() + "." : "")).join("-"))
    .join(" ");

function authorList(a: Name[]) {
  const one = (n: Name) => (n.literal ? n.literal : n.given ? `${n.family}, ${initials(n.given)}` : n.family!);
  const list = a.map(one);
  if (list.length === 1) return list[0];
  if (list.length > 20) return `${list.slice(0, 19).join(", ")}, … ${list[list.length - 1]}`;
  return `${list.slice(0, -1).join(", ")} i ${list[list.length - 1]}`;
}

const endDot = (t: string) => (/[.?!…]$/.test(t) ? t : t + ".");

/** Entrada en estil APA 7 (adaptat al català: «i» entre autors, «s. d.» sense data). */
export function bibEntry(r: Ref): Seg[] {
  const out: Seg[] = [];
  const add = (t: string, i = false) => t && out.push({ t, i });
  const year = `(${r.year ?? "s. d."}).`;
  const italicTitle = r.type === "book" || r.type === "webpage" || r.type === "report" || r.type === "thesis" || r.type === "document";
  const title = r.title || "Sense títol";
  if (r.author.length) {
    add(endDot(authorList(r.author)) + " ");
    add(year + " ");
    if (italicTitle) add(endDot(title), true);
    else add(endDot(title));
  } else {
    // Sense autor, el títol passa al davant.
    if (italicTitle) add(endDot(title), true);
    else add(endDot(title));
    add(" " + year);
  }
  if (r.type === "article-journal" && r.container) {
    add(" ");
    add(r.container + (r.volume ? ", " : ""), true);
    if (r.volume) add(r.volume, true);
    if (r.issue) add(`(${r.issue})`);
    add(r.page ? `, ${r.page.replace(/\s*[-–]\s*/, "-")}.` : ".");
  } else if (r.type === "chapter" && r.container) {
    add(" A ");
    add(r.container, true);
    add(r.page ? ` (pp. ${r.page.replace(/\s*[-–]\s*/, "-")}).` : ".");
    if (r.publisher) add(" " + endDot(r.publisher));
  } else if (r.type === "webpage") {
    if (r.container || r.publisher) add(" " + endDot((r.container || r.publisher)!));
  } else {
    if (r.publisher) add(" " + endDot(r.publisher));
  }
  if (r.doi) add(` https://doi.org/${r.doi}`);
  else if (r.url) add(` ${r.url}`);
  return out;
}

export const entryText = (r: Ref) => bibEntry(r).map((x) => x.t).join("");
/** La mateixa entrada en Markdown (cursives amb `*`). */
export const entryMarkdown = (r: Ref) =>
  bibEntry(r)
    .map((x) => (x.i ? x.t.replace(/^(\s*)(.*?)(\s*)$/, (_m, a, b, c) => (b ? `${a}*${b.replace(/\*/g, "\\*")}*${c}` : _m)) : x.t.replace(/\*/g, "\\*")))
    .join("");
