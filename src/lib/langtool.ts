// Corrector mentre escrius amb LanguageTool (regles de català mantingudes per Softcatalà).
// Fa servir el servei públic i gratuït (api.languagetool.org): no cal clau, però el text que es revisa
// surt de l'ordinador. Per això va desactivat fins que l'usuari l'activa. Límits del servei gratuït:
// unes 20 peticions per minut i 20 KB per petició; l'extensió de l'editor agrupa els paràgrafs.

import { t } from "../i18n";

export type LtLang = "ca-ES" | "es" | "en-US" | "auto";
export const LT_LANGS: Record<LtLang, string> = { "ca-ES": t("Català"), es: t("Castellà"), "en-US": t("Anglès"), auto: t("Detecta l'idioma") };

export type LtMatch = {
  offset: number;
  length: number;
  message: string;
  shortMessage?: string;
  replacements: { value: string }[];
  rule: { id: string; issueType?: string; category?: { id: string; name: string } };
};

const ENDPOINT = "https://api.languagetool.org/v2/check";

export class LtError extends Error {
  constructor(
    public kind: "rate" | "net" | "other",
    msg: string,
  ) {
    super(msg);
  }
}

/** Revisa un text. Torna els errors amb la posició (en caràcters UTF-16, com els strings de JS). */
export async function ltCheck(text: string, lang: LtLang, signal?: AbortSignal): Promise<LtMatch[]> {
  const body = new URLSearchParams({ text, language: lang, ...(lang === "auto" ? { preferredVariants: "ca-ES,es-ES,en-US" } : {}), level: "default" });
  let res: Response;
  try {
    res = await fetch(ENDPOINT, { method: "POST", body, signal, headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" } });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new LtError("net", t("No hi ha connexió amb el corrector."));
  }
  if (res.status === 429) throw new LtError("rate", t("El corrector gratuït té un límit de peticions per minut. Es reprendrà d'aquí a una estona."));
  if (!res.ok) throw new LtError("other", t("El corrector ha tornat un error ({status}).", { status: res.status }));
  const j = (await res.json()) as { matches?: LtMatch[] };
  return j.matches ?? [];
}

/** Paraules que l'usuari ha dit que estan bé (noms propis, tecnicismes…), compartides entre documents. */
const IGNORE_KEY = "inkfold.spell.ignore";
export function ignoredWords(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(IGNORE_KEY) || "[]") as string[]);
  } catch {
    return new Set();
  }
}
export function ignoreWord(w: string) {
  const s = ignoredWords();
  s.add(w);
  try {
    localStorage.setItem(IGNORE_KEY, JSON.stringify([...s].slice(-2000)));
  } catch {
    /* ignorat */
  }
}

/** Preferències del corrector (no són secretes). */
export function spellPrefs(): { on: boolean; lang: LtLang } {
  try {
    const v = JSON.parse(localStorage.getItem("inkfold.spell") || "{}") as { on?: boolean; lang?: LtLang };
    return { on: !!v.on, lang: v.lang && v.lang in LT_LANGS ? v.lang : "ca-ES" };
  } catch {
    return { on: false, lang: "ca-ES" };
  }
}
export function setSpellPrefs(p: { on: boolean; lang: LtLang }) {
  try {
    localStorage.setItem("inkfold.spell", JSON.stringify(p));
  } catch {
    /* ignorat */
  }
}

/** Tipus d'error per al color del subratllat: ortografia (vermell) o la resta (gramàtica i estil, ocre). */
export const isSpelling = (m: LtMatch) =>
  m.rule.issueType === "misspelling" || /MORFOLOGIK|SPELL|HUNSPELL|ACCENT|DIACRITIC/i.test(m.rule.id) || /^(TYPOS|DIACRITICS|CASING)$/i.test(m.rule.category?.id ?? "");

/* ---------- Revisió d'un tros sencer (pestanya IA, sense clau) ---------- */

export type LtEdit = { original: string; replacement: string; kind: "ortografia" | "gramàtica" | "puntuació" | "estil"; reason: string };
const LANG_NAME: Record<string, string> = { ca: t("català"), es: t("castellà"), en: t("anglès") };

/** Amplia un error amb la paraula d'abans i la de després, perquè el tros sigui fàcil de trobar (i únic) al text. */
export function withContext(text: string, off: number, len: number, rep: string): { original: string; replacement: string } {
  let a = off;
  let b = off + len;
  const word = /[\p{L}\p{N}·'’-]/u;
  // Fins a l'inici de la paraula d'abans (i el que hi ha entremig), sense passar d'un salt de línia.
  let k = a;
  while (k > 0 && text[k - 1] !== "\n" && !word.test(text[k - 1])) k--;
  while (k > 0 && word.test(text[k - 1])) k--;
  if (a - k <= 30) a = k;
  let m = b;
  while (m < text.length && text[m] !== "\n" && !word.test(text[m])) m++;
  while (m < text.length && word.test(text[m])) m++;
  if (m - b <= 30) b = m;
  return { original: text.slice(a, b), replacement: text.slice(a, off) + rep + text.slice(off + len, b) };
}

/** Revisa amb LanguageTool (gratuït, sense clau) i torna canvis en el mateix format que la IA. */
export async function ltReview(text: string, lang: "auto" | "ca" | "es" | "en", includeStyle: boolean): Promise<{ language: string; edits: LtEdit[] }> {
  const lt: LtLang = lang === "ca" ? "ca-ES" : lang === "es" ? "es" : lang === "en" ? "en-US" : "auto";
  // El servei gratuït accepta uns 20 KB per petició: es parteix per paràgrafs.
  const chunks: { start: number; text: string }[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + 18000);
    if (end < text.length) {
      const cut = text.lastIndexOf("\n\n", end);
      if (cut > start) end = cut;
    }
    chunks.push({ start, text: text.slice(start, end) });
    start = end;
  }
  const ignore = ignoredWords();
  const edits: LtEdit[] = [];
  let detected = "";
  for (const c of chunks) {
    const body = new URLSearchParams({ text: c.text, language: lt, ...(lt === "auto" ? { preferredVariants: "ca-ES,es-ES,en-US" } : {}), level: includeStyle ? "picky" : "default" });
    let res: Response;
    try {
      res = await fetch(ENDPOINT, { method: "POST", body, headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" } });
    } catch {
      throw new LtError("net", t("No hi ha connexió amb LanguageTool."));
    }
    if (res.status === 429) throw new LtError("rate", t("LanguageTool té un límit de peticions per minut. Torna-ho a provar d'aquí a una estona."));
    if (!res.ok) throw new LtError("other", t("LanguageTool ha tornat un error ({status}).", { status: res.status }));
    const j = (await res.json()) as { matches?: LtMatch[]; language?: { detectedLanguage?: { code?: string } } };
    detected ||= j.language?.detectedLanguage?.code?.slice(0, 2) ?? "";
    for (const m of j.matches ?? []) {
      const rep = m.replacements[0]?.value;
      if (rep == null) continue;
      const bad = c.text.slice(m.offset, m.offset + m.length);
      if (ignore.has(bad)) continue;
      const cat = m.rule.category?.id ?? "";
      const kind: LtEdit["kind"] = isSpelling(m) ? "ortografia" : /PUNCT|TYPOGRAPHY/i.test(cat) ? "puntuació" : /STYLE|REDUNDANCY|CLARITY/i.test(cat) || m.rule.issueType === "style" ? "estil" : "gramàtica";
      if (kind === "estil" && !includeStyle) continue;
      edits.push({ ...withContext(text, c.start + m.offset, m.length, rep), kind, reason: m.message });
    }
  }
  return { language: LANG_NAME[detected] ?? (lang !== "auto" ? LANG_NAME[lang] : t("idioma detectat")), edits };
}
