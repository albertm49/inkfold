import { api } from "./api";
// Fonts bibliogràfiques i format de les cites. Les fonts viuen al frontmatter del document
// (`references:`), en el format CSL que entén Pandoc, i les cites al text són les de Pandoc:
//   text [@ferrer2020, p. 23] i més text [@puig2019; @soler2021].
// Aquí només hi ha funcions pures: llegir les fonts (tolerant el que s'hagi escrit a mà),
// formatar-les en estil autor-any (APA, en català) o numèric, i crear claus noves.

import { t } from "../i18n";

export type CiteStyle = "apa" | "num" | "chicago" | "vancouver";
export const CITE_STYLES: Record<CiteStyle, string> = { apa: t("Autor i any (APA)"), chicago: t("Autor i any (Chicago)"), num: t("Numèric [1]"), vancouver: t("Vancouver [1]") };
/** Estils amb números al text ([1]) i la bibliografia per ordre de primera cita. */
export const isNumeric = (st: CiteStyle) => st === "num" || st === "vancouver";

export type RefType = "book" | "article-journal" | "chapter" | "webpage" | "report" | "thesis" | "document";
export const REF_TYPES: Record<RefType, string> = {
  book: t("Llibre"),
  "article-journal": t("Article de revista"),
  chapter: t("Capítol de llibre"),
  webpage: t("Pàgina web"),
  report: t("Informe"),
  thesis: t("Tesi o treball acadèmic"),
  document: t("Altres"),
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
  if (a.length === 2) return `${famOf(a[0])} ${t("i|entre autors")} ${famOf(a[1])}`;
  return `${famOf(a[0])} et al.`;
}

/** Ordre de les fonts: per ordre de primera cita (numèric) o per autor i any (APA). Torna els ids. */
export function bibOrder(cited: string[], refs: Ref[], style: CiteStyle): string[] {
  const known = new Map(refs.map((r) => [r.id, r]));
  const uniq = [...new Set(cited)].filter((id) => known.has(id));
  if (isNumeric(style)) return uniq;
  const key = (id: string) => {
    const r = known.get(id)!;
    return `${fold(r.author.length ? r.author.map(famOf).join(" ") : r.title)} ${r.year ?? 9999}`;
  };
  return uniq.sort((a, b) => key(a).localeCompare(key(b), "ca"));
}

/** Text de la cita al text: «(Ferrer, 2020, p. 23)» o «[1, p. 23]». `num` dona el número de cada font. */
export function citeLabel(items: CiteItem[], refs: Map<string, Ref>, style: CiteStyle, num: Map<string, number>, suf?: Map<string, string>): { text: string; missing: string[] } {
  const missing = items.filter((i) => !refs.has(i.id)).map((i) => i.id);
  if (isNumeric(style)) {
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
    const y = `${r.year ?? "s. d."}${suf?.get(r.id) ?? ""}`;
    if (style === "chicago") {
      // Chicago autor-data: «(Ferrer 2020, 23)», sense coma després de l'autor i sense «p.».
      const l = (i.locator ?? "").trim();
      return `${authorsShort(r)} ${y}${l ? `, ${l}` : ""}`;
    }
    const l = locatorText(i.locator);
    return `${authorsShort(r)}, ${y}${l ? `, ${l}` : ""}`;
  });
  return { text: `(${parts.join("; ")})`, missing };
}

/**
 * Lletres per distingir fonts del mateix autor i el mateix any (Ferrer, 2020a; Ferrer, 2020b),
 * com demanen l'APA i el Chicago. Les lletres segueixen l'ordre dels títols.
 */
export function yearSuffixes(refs: Ref[]): Map<string, string> {
  const groups = new Map<string, Ref[]>();
  for (const r of refs) {
    if (!r.author.length) continue;
    const k = `${fold(r.author.map(famOf).join("|"))}#${r.year ?? "sd"}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const out = new Map<string, string>();
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => fold(a.title).localeCompare(fold(b.title), "ca"));
    g.forEach((r, i) => out.set(r.id, String.fromCharCode(97 + (i % 26))));
  }
  return out;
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
  return `${list.slice(0, -1).join(", ")} ${t("i|entre autors")} ${list[list.length - 1]}`;
}

const endDot = (t: string) => (/[.?!…]$/.test(t) ? t : t + ".");

/** Autors en estil Chicago: el primer amb el cognom davant, la resta amb el nom davant. */
function chicagoAuthors(a: Name[]) {
  const first = (n: Name) => (n.literal ? n.literal : n.given ? `${n.family}, ${n.given}` : n.family!);
  const rest = (n: Name) => (n.literal ? n.literal : n.given ? `${n.given} ${n.family}` : n.family!);
  const list = a.map((n, i) => (i === 0 ? first(n) : rest(n)));
  if (list.length === 1) return list[0];
  if (list.length > 10) return `${list.slice(0, 7).join(", ")} et al`;
  return `${list.slice(0, -1).join(", ")} ${t("i|entre autors")} ${list[list.length - 1]}`;
}

/** Entrada en estil Chicago autor-data (17a ed., adaptat al català). */
function chicagoEntry(r: Ref, suf: string): Seg[] {
  const out: Seg[] = [];
  const add = (t: string, i = false) => t && out.push({ t, i });
  const year = `${r.year ?? "s. d."}${suf}.`;
  const italicTitle = r.type !== "article-journal" && r.type !== "chapter";
  const title = r.title || t("Sense títol");
  if (r.author.length) add(`${endDot(chicagoAuthors(r.author))} ${year} `);
  if (italicTitle) add(endDot(title), true);
  else add(`«${title.replace(/[.]$/, "")}».`);
  if (!r.author.length) add(` ${year}`);
  if (r.type === "article-journal" && r.container) {
    add(" ");
    add(r.container, true);
    if (r.volume) add(` ${r.volume}`);
    if (r.issue) add(` (${r.issue})`);
    add(r.page ? `: ${r.page.replace(/\s*[-–]\s*/, "-")}.` : ".");
  } else if (r.type === "chapter" && r.container) {
    add(" A ");
    add(r.container, true);
    add(r.page ? `, ${r.page.replace(/\s*[-–]\s*/, "-")}.` : ".");
    if (r.publisher) add(` ${r.place ? `${r.place}: ` : ""}${endDot(r.publisher)}`);
  } else if (r.publisher || r.container) {
    add(` ${r.place ? `${r.place}: ` : ""}${endDot((r.publisher || r.container)!)}`);
  }
  if (r.doi) add(` https://doi.org/${r.doi}.`);
  else if (r.url) add(` ${r.url}.`);
  return out;
}

/** Autors en estil Vancouver: «Ferrer L, Garcia-Puig JM»; més de sis, els sis primers i «et al.». */
function vancouverAuthors(a: Name[]) {
  const ini = (g?: string) => (g ?? "").split(/[\s-]+/).filter(Boolean).map((p) => p[0].toUpperCase()).join("");
  const one = (n: Name) => (n.literal ? n.literal : n.given ? `${n.family} ${ini(n.given)}` : n.family!);
  const list = a.map(one);
  return list.length > 6 ? `${list.slice(0, 6).join(", ")}, et al` : list.join(", ");
}

/** Entrada en estil Vancouver (ICMJE / NLM), adaptat al català: sense cursives, l'any després de l'editorial. */
function vancouverEntry(r: Ref): Seg[] {
  const parts: string[] = [];
  const title = (r.title || t("Sense títol")).replace(/[.]$/, "");
  const year = r.year ? String(r.year) : t("s. d.");
  const pages = r.page?.replace(/\s*[-–]\s*/, "-");
  const pub = [r.place, r.publisher].filter(Boolean).join(": ");
  if (r.author.length) parts.push(endDot(vancouverAuthors(r.author)));
  if (r.type === "article-journal") {
    parts.push(endDot(title));
    // Revista. Any;volum(número):pàgines.
    let src = `${r.container ? r.container.replace(/[.]$/, "") + ". " : ""}${year}`;
    if (r.volume) src += `;${r.volume}`;
    if (r.issue) src += `(${r.issue})`;
    if (pages) src += `:${pages}`;
    parts.push(endDot(src));
  } else if (r.type === "chapter") {
    parts.push(endDot(title));
    parts.push(`${t("A")}: ${endDot(r.container ?? "")}`.replace(/: \.$/, ":"));
    parts.push(endDot(`${pub ? pub + "; " : ""}${year}`) + (pages ? ` p. ${pages}.` : ""));
  } else if (r.type === "webpage") {
    parts.push(`${title} [${t("Internet")}].`);
    const site = r.container || r.publisher;
    parts.push(endDot(`${site ? site + "; " : ""}${year}`));
  } else {
    parts.push(r.type === "thesis" ? `${title} [${t("tesi")}].` : endDot(title));
    parts.push(endDot(`${pub ? pub + "; " : ""}${year}`));
  }
  if (r.doi) parts.push(`doi:${r.doi}`);
  else if (r.url) parts.push(`${t("Disponible a")}: ${r.url}`);
  return [{ t: parts.join(" ") }];
}

/** Entrada en estil APA 7 (adaptat al català: «i» entre autors, «s. d.» sense data), o Chicago si es demana.
 *  `suf` és la lletra que distingeix fonts del mateix autor i any. */
export function bibEntry(r: Ref, style: CiteStyle = "apa", suf = ""): Seg[] {
  if (style === "chicago") return chicagoEntry(r, suf);
  if (style === "vancouver") return vancouverEntry(r);
  const out: Seg[] = [];
  const add = (t: string, i = false) => t && out.push({ t, i });
  const year = `(${r.year ?? "s. d."}${style === "apa" ? suf : ""}).`;
  const italicTitle = r.type === "book" || r.type === "webpage" || r.type === "report" || r.type === "thesis" || r.type === "document";
  const title = r.title || t("Sense títol");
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

export const entryText = (r: Ref, style: CiteStyle = "apa", suf = "") => bibEntry(r, style, suf).map((x) => x.t).join("");
/** La mateixa entrada en Markdown (cursives amb `*`). */
export const entryMarkdown = (r: Ref, style: CiteStyle = "apa", suf = "") =>
  bibEntry(r, style, suf)
    .map((x) => (x.i ? x.t.replace(/^(\s*)(.*?)(\s*)$/, (_m, a, b, c) => (b ? `${a}*${b.replace(/\*/g, "\\*")}*${c}` : _m)) : x.t.replace(/\*/g, "\\*")))
    .join("");

/* ---------- Importar fonts ---------- */

/** Treu les claus i ordres de LaTeX més habituals d'un camp de BibTeX («{\\'e}» → «é»). */
function texText(t: string) {
  const acc: Record<string, Record<string, string>> = {
    "'": { a: "á", e: "é", i: "í", o: "ó", u: "ú", A: "Á", E: "É", I: "Í", O: "Ó", U: "Ú" },
    "`": { a: "à", e: "è", i: "ì", o: "ò", u: "ù", A: "À", E: "È", O: "Ò" },
    '"': { a: "ä", e: "ë", i: "ï", o: "ö", u: "ü", A: "Ä", O: "Ö", U: "Ü" },
    "^": { a: "â", e: "ê", i: "î", o: "ô", u: "û" },
    "~": { n: "ñ", N: "Ñ", a: "ã", o: "õ" },
    c: { c: "ç", C: "Ç" },
  };
  return t
    .replace(/\\([`'"^~]|c\s?)\{?\\?([a-zA-Z])\}?/g, (m, a: string, ch: string) => acc[a.trim()]?.[ch] ?? m)
    .replace(/\\l\.?l/g, "l·l")
    .replace(/\\&/g, "&")
    .replace(/\\textit\{([^}]*)\}|\\emph\{([^}]*)\}/g, (_m, a, b) => a ?? b)
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const BIB_TYPES: Record<string, RefType> = {
  book: "book",
  article: "article-journal",
  incollection: "chapter",
  inbook: "chapter",
  inproceedings: "chapter",
  online: "webpage",
  misc: "document",
  techreport: "report",
  report: "report",
  phdthesis: "thesis",
  mastersthesis: "thesis",
  thesis: "thesis",
};

/** Llegeix un fitxer BibTeX o BibLaTeX (de Zotero, Mendeley…) i torna les fonts en CSL, a punt per desar. */
export function parseBibtex(src: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const re = /@(\w+)\s*\{\s*([^,\s]+)\s*,/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const kind = m[1].toLowerCase();
    if (kind === "comment" || kind === "string" || kind === "preamble") continue;
    // Camps fins a la clau de tancament que equilibra la de l'entrada.
    let i = re.lastIndex;
    let depth = 1;
    const start = i;
    for (; i < src.length && depth > 0; i++) {
      if (src[i] === "{") depth++;
      else if (src[i] === "}") depth--;
    }
    const body = src.slice(start, i - 1);
    re.lastIndex = i;
    const f: Record<string, string> = {};
    let j = 0;
    while (j < body.length) {
      const fm = /\s*([A-Za-z][\w-]*)\s*=\s*/y;
      fm.lastIndex = j;
      const k = fm.exec(body);
      if (!k) break;
      j = fm.lastIndex;
      let v = "";
      if (body[j] === "{") {
        let d = 0;
        const s0 = j;
        for (; j < body.length; j++) {
          if (body[j] === "{") d++;
          else if (body[j] === "}" && --d === 0) break;
        }
        v = body.slice(s0 + 1, j);
        j++;
      } else if (body[j] === '"') {
        const e = body.indexOf('"', j + 1);
        v = body.slice(j + 1, e < 0 ? body.length : e);
        j = e < 0 ? body.length : e + 1;
      } else {
        const e = body.slice(j).search(/[,\n]/);
        v = body.slice(j, e < 0 ? body.length : j + e);
        j = e < 0 ? body.length : j + e;
      }
      f[k[1].toLowerCase()] = v;
      const c = body.indexOf(",", j);
      j = c < 0 ? body.length : c + 1;
    }
    const names = (v?: string) =>
      (v ?? "")
        .split(/\s+and\s+/i)
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => (/^\{.*\}$/.test(x) ? { literal: texText(x) } : parseName(texText(x))))
        .filter((x): x is Name => !!x);
    const year = parseInt((f.year || f.date || "").slice(0, 4), 10);
    const r: Omit<Ref, "raw"> = {
      id: m[2],
      type: BIB_TYPES[kind] ?? "document",
      author: names(f.author || f.editor),
      year: Number.isFinite(year) ? year : undefined,
      title: texText(f.title || ""),
      publisher: texText(f.publisher || f.institution || f.school || f.organization || "") || undefined,
      place: texText(f.address || f.location || "") || undefined,
      container: texText(f.journal || f.journaltitle || f.booktitle || "") || undefined,
      volume: f.volume ? texText(f.volume) : undefined,
      issue: f.number || f.issue ? texText(f.number || f.issue) : undefined,
      page: f.pages ? texText(f.pages).replace(/--/g, "-") : undefined,
      doi: f.doi ? texText(f.doi) : undefined,
      url: f.url ? f.url.trim() : undefined,
    };
    out.push(toCsl(r));
  }
  return out;
}

/** Converteix la resposta CSL-JSON de doi.org en una font (amb una clau nova que no es repeteixi). */
export function fromCslJson(j: Record<string, unknown>, taken: Iterable<string>): Record<string, unknown> {
  const tmap: Record<string, RefType> = { "journal-article": "article-journal", "article-journal": "article-journal", book: "book", "book-chapter": "chapter", chapter: "chapter", report: "report", thesis: "thesis", dissertation: "thesis", webpage: "webpage" };
  const issued = (j.issued ?? j["published-print"] ?? j["published-online"]) as { "date-parts"?: number[][] } | undefined;
  const year = issued?.["date-parts"]?.[0]?.[0];
  const author = (Array.isArray(j.author) ? j.author : []).map((a) => parseName(a)).filter((x): x is Name => !!x);
  const first = (v: unknown) => (Array.isArray(v) ? s(v[0]) : s(v));
  const r: Omit<Ref, "raw"> = {
    id: "",
    type: tmap[s(j.type)] ?? "document",
    author,
    year: typeof year === "number" ? year : undefined,
    title: first(j.title),
    container: first(j["container-title"]) || undefined,
    publisher: s(j.publisher) || undefined,
    place: s(j["publisher-place"]) || undefined,
    volume: s(j.volume) || undefined,
    issue: s(j.issue) || undefined,
    page: s(j.page) || undefined,
    doi: s(j.DOI) || undefined,
    url: s(j.URL) || undefined,
  };
  r.id = newRefId(r, taken);
  return toCsl(r);
}

/** Busca una font per DOI a doi.org (format CSL-JSON). Accepta «10.xxx/…» o l'enllaç sencer. */
export async function fetchDoi(doi: string, taken: Iterable<string>): Promise<Record<string, unknown>> {
  const d = doi.trim().replace(/^(https?:\/\/)?(dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "");
  if (!/^10\.\d{4,9}\/\S+$/.test(d)) throw new Error(t("Això no sembla un DOI. Ha de començar per 10. (per exemple, 10.1038/nature12373)."));
  let res: Response;
  try {
    res = await fetch(`https://doi.org/${encodeURIComponent(d).replace(/%2F/g, "/")}`, { headers: { Accept: "application/vnd.citationstyles.csl+json" } });
  } catch {
    throw new Error(t("No s'ha pogut connectar amb doi.org. Comprova la connexió."));
  }
  if (res.status === 404) throw new Error(t("No s'ha trobat cap publicació amb aquest DOI."));
  if (!res.ok) throw new Error(t("doi.org ha respost amb un error ({status}).", { status: res.status }));
  return fromCslJson((await res.json()) as Record<string, unknown>, taken);
}

/* ---------- Fonts d'altres documents ---------- */

/** Clau per reconèixer la mateixa font en documents diferents: el DOI o, si no en té, autors, any i títol. */
export function refKey(r: Ref): string {
  if (r.doi) return "doi:" + r.doi.toLowerCase();
  const words = (x: string) => fold(x).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return `${words(r.author.map((a) => a.literal ?? a.family ?? "").join(" "))}|${r.year ?? ""}|${words(r.title)}`;
}

export type LibraryRef = { ref: Ref; raw: Record<string, unknown>; from: string };

/** Les fonts dels altres documents de la biblioteca, sense repetir-ne cap ni les que ja té aquest document.
 *  Cada document continua tenint les seves fonts al seu frontmatter: triar-ne una la copia al document actual. */
export function libraryRefs(docs: { path: string; title: string; references: unknown }[], current: string | null, own: Ref[]): LibraryRef[] {
  const seen = new Set(own.map(refKey));
  const out: LibraryRef[] = [];
  for (const d of docs) {
    if (d.path === current) continue;
    for (const r of readRefs(d.references)) {
      const k = refKey(r);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ ref: r, raw: r.raw, from: d.title });
    }
  }
  return out.sort((a, b) => fold(authorsShort(a.ref)).localeCompare(fold(authorsShort(b.ref)), "ca"));
}

/* ---------- Zotero ---------- */

/** Busca a Zotero (l'app de l'ordinador ha d'estar oberta i amb l'API local activada). Torna CSL JSON. */
export async function zoteroSearch(q: string): Promise<Record<string, unknown>[]> {
  let raw: string;
  try {
    raw = await api.zoteroSearch(q);
  } catch (e) {
    const m = String(e instanceof Error ? e.message : e);
    if (m === "zotero:closed") throw new Error(t("No trobo Zotero. Obre l'app de Zotero a l'ordinador i torna-ho a provar."));
    if (m === "zotero:off") throw new Error(t("Zotero és obert però no deixa que altres apps hi accedeixin. A Zotero, ves a Configuració → Avançat i activa «Permet que altres aplicacions d'aquest ordinador es comuniquin amb Zotero»."));
    throw e instanceof Error ? e : new Error(m);
  }
  const j = JSON.parse(raw) as unknown;
  const items = Array.isArray(j) ? j : j && typeof j === "object" && Array.isArray((j as { items?: unknown }).items) ? (j as { items: unknown[] }).items : [];
  return items.filter((x): x is Record<string, unknown> => !!x && typeof x === "object");
}
