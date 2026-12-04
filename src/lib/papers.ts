// Cerca d'articles a OpenAlex: de cada resultat en surt una font (CSL) per a la bibliografia i, si és d'accés
// obert, l'adreça del PDF per baixar-lo a la biblioteca i llegir-lo amb el lector de PDF.
import { api } from "./api";
import { t } from "../i18n";

export type Paper = {
  id: string;
  title: string;
  year?: number;
  authors: string[];
  venue?: string;
  cited: number;
  doi?: string;
  oa: boolean;
  pdf?: string;
  landing?: string;
  csl: Record<string, unknown>;
};

const KEY = "qn.openalex.key";
export const openAlexKey = () => {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};
export const setOpenAlexKey = (k: string) => {
  try {
    if (k.trim()) localStorage.setItem(KEY, k.trim());
    else localStorage.removeItem(KEY);
  } catch {
    /* sense emmagatzematge */
  }
};

const TYPE: Record<string, string> = {
  article: "article-journal",
  review: "article-journal",
  letter: "article-journal",
  editorial: "article-journal",
  preprint: "article-journal",
  book: "book",
  monograph: "book",
  "book-chapter": "chapter",
  dissertation: "thesis",
  report: "report",
  dataset: "document",
};

/** «Toni Lyn Morelli» → { given: "Toni Lyn", family: "Morelli" }. */
export function splitName(full: string): { family: string; given?: string } {
  const parts = full.trim().split(/\s+/);
  if (parts.length < 2) return { family: full.trim() };
  // Partícules que van amb el cognom: «Ludwig van Beethoven», «Juan de la Cruz».
  let i = parts.length - 1;
  while (i > 1 && /^(van|von|der|den|de|del|la|da|di|dos|du|le)$/i.test(parts[i - 1])) i--;
  return { family: parts.slice(i).join(" "), given: parts.slice(0, i).join(" ") };
}

const s = (v: unknown) => (typeof v === "string" ? v : "");

/** Un resultat d'OpenAlex convertit en el que mostra la llista i la font CSL. */
export function paperOf(w: Record<string, unknown>): Paper | null {
  const title = s(w.title).replace(/<[^>]+>/g, "").trim();
  if (!title) return null;
  const year = typeof w.publication_year === "number" ? w.publication_year : undefined;
  const authors = (Array.isArray(w.authorships) ? w.authorships : []).map((a) => s((a as { author?: { display_name?: unknown } })?.author?.display_name)).filter(Boolean);
  const loc = (w.primary_location ?? {}) as { source?: { display_name?: unknown } | null; landing_page_url?: unknown };
  const venue = s(loc.source?.display_name) || undefined;
  const oaLoc = (w.best_oa_location ?? {}) as { pdf_url?: unknown; landing_page_url?: unknown } | null;
  const oa = !!(w.open_access as { is_oa?: boolean } | undefined)?.is_oa;
  const pdf = s(oaLoc?.pdf_url) || undefined;
  const doi = s(w.doi).replace(/^https?:\/\/(dx\.)?doi\.org\//i, "") || undefined;
  const b = (w.biblio ?? {}) as { volume?: unknown; issue?: unknown; first_page?: unknown; last_page?: unknown };
  const page = [s(b.first_page), s(b.last_page)].filter(Boolean).join("-");
  const csl: Record<string, unknown> = {
    type: TYPE[s(w.type)] ?? "article-journal",
    title,
    author: authors.slice(0, 30).map(splitName),
    ...(year ? { issued: { "date-parts": [[year]] } } : {}),
    ...(venue ? { "container-title": venue } : {}),
    ...(s(b.volume) ? { volume: s(b.volume) } : {}),
    ...(s(b.issue) ? { issue: s(b.issue) } : {}),
    ...(page ? { page } : {}),
    ...(doi ? { DOI: doi } : {}),
    ...(!doi && s(loc.landing_page_url) ? { URL: s(loc.landing_page_url) } : {}),
  };
  return { id: s(w.id), title, year, authors, venue, cited: Number(w.cited_by_count) || 0, doi, oa, pdf, landing: s(oaLoc?.landing_page_url) || s(loc.landing_page_url) || undefined, csl };
}

export type PaperQuery = { q: string; page: number; oa: boolean; from?: number; sort: "" | "cited" | "recent" };

export async function searchPapers(o: PaperQuery): Promise<{ total: number; items: Paper[] }> {
  let raw: string;
  try {
    raw = await api.papersSearch(o.q, o.page, o.oa, o.from ?? null, o.sort, openAlexKey() || null);
  } catch (e) {
    const m = String(e instanceof Error ? e.message : e);
    if (m === "papers:limit") throw new Error(t("S'ha acabat la quota gratuïta de cerques d'avui per a aquesta connexió. Pots crear una clau gratuïta d'OpenAlex (openalex.org/settings/api) i posar-la a sota."));
    throw e instanceof Error ? e : new Error(m);
  }
  const j = JSON.parse(raw) as { meta?: { count?: number }; results?: unknown[] };
  const items = (j.results ?? []).map((w) => (w && typeof w === "object" ? paperOf(w as Record<string, unknown>) : null)).filter((x): x is Paper => !!x);
  return { total: Number(j.meta?.count) || 0, items };
}

/** Nom del PDF baixat: «Cognom (2020) - Títol». */
export function pdfName(p: Paper) {
  const who = p.authors[0] ? splitName(p.authors[0]).family + (p.authors.length > 1 ? " et al." : "") : "";
  return `${who}${p.year ? ` (${p.year})` : ""}${who || p.year ? " - " : ""}${p.title}`.slice(0, 110);
}

export const PAPERS_FOLDER = "Articles";

/** Baixa el PDF a la carpeta «Articles» de la biblioteca. Torna la ruta relativa. */
export async function downloadPaper(p: Paper): Promise<string> {
  if (!p.pdf) throw new Error(t("Aquest article no té cap PDF d'accés obert."));
  try {
    return await api.paperPdf(p.pdf, PAPERS_FOLDER, pdfName(p));
  } catch (e) {
    const m = String(e instanceof Error ? e.message : e);
    if (m === "pdf:notpdf") throw new Error(t("L'editorial no deixa baixar el PDF directament. Obre la pàgina de l'article per baixar-lo."));
    throw e instanceof Error ? e : new Error(m);
  }
}
