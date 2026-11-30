// Idioma de la interfície: català (l'original), castellà i anglès.
// El text català és la clau: `t("Desat al disc")`. Els diccionaris (es.json, en.json) el tradueixen;
// si en falta una traducció, surt en català, així una cadena nova mai no trenca res.
// Variables entre claus: `t("{n} diapositives", { n: 3 })`. Les claus de dins no es tradueixen.
// En canviar d'idioma es recarrega la finestra (els documents ja estan desats): així també es tradueixen
// els textos que es calculen en carregar els mòduls (llistes de pestanyes, menús…).
import en from "./en.json";
import es from "./es.json";

export type Lang = "ca" | "es" | "en";
export const LANGS: [Lang, string][] = [
  ["ca", "Català"],
  ["es", "Castellano"],
  ["en", "English"],
];
const KEY = "inkfold.lang";

function load(): Lang {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "ca" || v === "es" || v === "en") return v;
  } catch {
    /* sense emmagatzematge */
  }
  // Per defecte, català (l'idioma original de l'app); es canvia a ⌘K o a la pantalla d'inici.
  return "ca";
}

let lang: Lang = load();
const DICTS: Record<Lang, Record<string, string> | null> = { ca: null, es: es as Record<string, string>, en: en as Record<string, string> };

export const currentLang = () => lang;

/** Una mateixa paraula catalana pot necessitar traduccions diferents segons el lloc: `t("Títol|font")`
 *  es tradueix per la clau sencera i, en català (o si no hi ha traducció), mostra només «Títol». */
export function t(s: string, vars?: Record<string, string | number>): string {
  const d = DICTS[lang];
  let out = (d && d[s]) || s.replace(/\|[^|]*$/, "");
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
  return out;
}

/** Nom de l'idioma per a les instruccions de la IA («Explain in …»). */
export const langForAi = () => (lang === "es" ? "Spanish" : lang === "en" ? "English" : "Catalan");
/** Codi per a les dates i els números (toLocaleString). */
export const locale = () => (lang === "es" ? "es" : lang === "en" ? "en" : "ca");

export function setLang(l: Lang) {
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* ignorat */
  }
  lang = l;
}
