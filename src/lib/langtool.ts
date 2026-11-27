// Corrector mentre escrius amb LanguageTool (regles de català mantingudes per Softcatalà).
// Fa servir el servei públic i gratuït (api.languagetool.org): no cal clau, però el text que es revisa
// surt de l'ordinador. Per això va desactivat fins que l'usuari l'activa. Límits del servei gratuït:
// unes 20 peticions per minut i 20 KB per petició; l'extensió de l'editor agrupa els paràgrafs.

export type LtLang = "ca-ES" | "es" | "en-US" | "auto";
export const LT_LANGS: Record<LtLang, string> = { "ca-ES": "Català", es: "Castellà", "en-US": "Anglès", auto: "Detecta l'idioma" };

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
    throw new LtError("net", "No hi ha connexió amb el corrector.");
  }
  if (res.status === 429) throw new LtError("rate", "El corrector gratuït té un límit de peticions per minut. Es reprendrà d'aquí a una estona.");
  if (!res.ok) throw new LtError("other", `El corrector ha tornat un error (${res.status}).`);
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
