// Tipografies: les que porta l'app (funcionen sense internet) i les que importes de Google Fonts.
// Les incloses es carreguen només quan un document les fa servir. Les de Google Fonts es baixen una vegada a la
// carpeta de la biblioteca (`.inkfold/fonts/`), de manera que viatgen amb els documents i no cal connexió per veure-les.
import { api } from "./api";

export type FontCat = "serif" | "sans" | "display";
export type FontInfo = { name: string; stack: string; cat: FontCat; /** Nom que fa servir Word (si és un equivalent mètric). */ word?: string; note?: string };

const serif = "Georgia, 'Times New Roman', serif";
const sans = "system-ui, -apple-system, 'Segoe UI', Arial, sans-serif";

/** Tipografies incloses. Les cinc primeres ja hi eren (es carreguen sempre: són les de la interfície i les plantilles). */
export const BUILTIN: FontInfo[] = [
  { name: "Literata", stack: `'Literata Variable', Literata, ${serif}`, cat: "serif" },
  { name: "Source Serif 4", stack: `'Source Serif 4 Variable', 'Source Serif 4', ${serif}`, cat: "serif" },
  { name: "Inter", stack: `'Inter Variable', Inter, ${sans}`, cat: "sans" },
  { name: "IBM Plex Sans", stack: `'IBM Plex Sans', ${sans}`, cat: "sans" },
  { name: "Instrument Sans", stack: `'Instrument Sans Variable', 'Instrument Sans', ${sans}`, cat: "sans" },
  // Equivalents de les de Word (mateixes mides de lletra): un document de Word ocupa les mateixes pàgines.
  { name: "Times New Roman", stack: `'Tinos', 'Times New Roman', Times, serif`, cat: "serif", word: "Times New Roman", note: "Tinos" },
  { name: "Arial", stack: `'Arimo', Arial, Helvetica, sans-serif`, cat: "sans", word: "Arial", note: "Arimo" },
  { name: "Calibri", stack: `'Carlito', Calibri, ${sans}`, cat: "sans", word: "Calibri", note: "Carlito" },
  { name: "Cambria", stack: `'Caladea', Cambria, ${serif}`, cat: "serif", word: "Cambria", note: "Caladea" },
  { name: "EB Garamond", stack: `'EB Garamond Variable', 'EB Garamond', Garamond, ${serif}`, cat: "serif" },
  { name: "Lora", stack: `'Lora Variable', Lora, ${serif}`, cat: "serif" },
  { name: "Merriweather", stack: `'Merriweather Variable', Merriweather, ${serif}`, cat: "serif" },
  { name: "Crimson Pro", stack: `'Crimson Pro Variable', 'Crimson Pro', ${serif}`, cat: "serif" },
  { name: "Libre Baskerville", stack: `'Libre Baskerville', Baskerville, ${serif}`, cat: "serif" },
  { name: "Playfair Display", stack: `'Playfair Display Variable', 'Playfair Display', ${serif}`, cat: "display" },
  { name: "Fraunces", stack: `'Fraunces Variable', Fraunces, ${serif}`, cat: "display" },
  { name: "Montserrat", stack: `'Montserrat Variable', Montserrat, ${sans}`, cat: "sans" },
  { name: "Open Sans", stack: `'Open Sans Variable', 'Open Sans', ${sans}`, cat: "sans" },
  { name: "Roboto", stack: `'Roboto Variable', Roboto, ${sans}`, cat: "sans" },
  { name: "Poppins", stack: `'Poppins', ${sans}`, cat: "sans" },
  { name: "Nunito", stack: `'Nunito Variable', Nunito, ${sans}`, cat: "sans" },
  { name: "Work Sans", stack: `'Work Sans Variable', 'Work Sans', ${sans}`, cat: "sans" },
  { name: "DM Sans", stack: `'DM Sans Variable', 'DM Sans', ${sans}`, cat: "sans" },
];

/** Com es carrega cada tipografia inclosa (les cinc de sempre ja són a `main.tsx`). */
const LOADERS: Record<string, () => Promise<unknown>> = {
  "Times New Roman": () => Promise.all([import("@fontsource/tinos/400.css"), import("@fontsource/tinos/400-italic.css"), import("@fontsource/tinos/700.css"), import("@fontsource/tinos/700-italic.css")]),
  Arial: () => Promise.all([import("@fontsource/arimo/400.css"), import("@fontsource/arimo/400-italic.css"), import("@fontsource/arimo/700.css"), import("@fontsource/arimo/700-italic.css")]),
  Calibri: () => Promise.all([import("@fontsource/carlito/400.css"), import("@fontsource/carlito/400-italic.css"), import("@fontsource/carlito/700.css"), import("@fontsource/carlito/700-italic.css")]),
  Cambria: () => Promise.all([import("@fontsource/caladea/400.css"), import("@fontsource/caladea/400-italic.css"), import("@fontsource/caladea/700.css"), import("@fontsource/caladea/700-italic.css")]),
  "Libre Baskerville": () => Promise.all([import("@fontsource/libre-baskerville/400.css"), import("@fontsource/libre-baskerville/400-italic.css"), import("@fontsource/libre-baskerville/700.css")]),
  Poppins: () => Promise.all([import("@fontsource/poppins/400.css"), import("@fontsource/poppins/400-italic.css"), import("@fontsource/poppins/700.css"), import("@fontsource/poppins/700-italic.css")]),
  "EB Garamond": () => Promise.all([import("@fontsource-variable/eb-garamond/wght.css"), import("@fontsource-variable/eb-garamond/wght-italic.css")]),
  Lora: () => Promise.all([import("@fontsource-variable/lora/wght.css"), import("@fontsource-variable/lora/wght-italic.css")]),
  Merriweather: () => Promise.all([import("@fontsource-variable/merriweather/wght.css"), import("@fontsource-variable/merriweather/wght-italic.css")]),
  "Crimson Pro": () => Promise.all([import("@fontsource-variable/crimson-pro/wght.css"), import("@fontsource-variable/crimson-pro/wght-italic.css")]),
  "Playfair Display": () => Promise.all([import("@fontsource-variable/playfair-display/wght.css"), import("@fontsource-variable/playfair-display/wght-italic.css")]),
  Fraunces: () => Promise.all([import("@fontsource-variable/fraunces/wght.css"), import("@fontsource-variable/fraunces/wght-italic.css")]),
  Montserrat: () => Promise.all([import("@fontsource-variable/montserrat/wght.css"), import("@fontsource-variable/montserrat/wght-italic.css")]),
  "Open Sans": () => Promise.all([import("@fontsource-variable/open-sans/wght.css"), import("@fontsource-variable/open-sans/wght-italic.css")]),
  Roboto: () => Promise.all([import("@fontsource-variable/roboto/wght.css"), import("@fontsource-variable/roboto/wght-italic.css")]),
  Nunito: () => Promise.all([import("@fontsource-variable/nunito/wght.css"), import("@fontsource-variable/nunito/wght-italic.css")]),
  "Work Sans": () => Promise.all([import("@fontsource-variable/work-sans/wght.css"), import("@fontsource-variable/work-sans/wght-italic.css")]),
  "DM Sans": () => Promise.all([import("@fontsource-variable/dm-sans/wght.css"), import("@fontsource-variable/dm-sans/wght-italic.css")]),
};

const loaded = new Set<string>();
/** Carrega una tipografia inclosa la primera vegada que es fa servir. */
export function ensureFont(name: string) {
  if (loaded.has(name)) return;
  loaded.add(name);
  void LOADERS[name]?.().catch(() => loaded.delete(name));
}

/** Tipografies importades (Google Fonts) de la biblioteca oberta. */
let custom: FontInfo[] = [];
const listeners = new Set<() => void>();
export const customFonts = () => custom;
export function onFontsChange(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const allFonts = (): FontInfo[] => [...BUILTIN, ...custom.filter((c) => !BUILTIN.some((b) => b.name === c.name))];
export const fontInfo = (name: string) => allFonts().find((f) => f.name === name);

/** Un nom de tipografia que es pot escriure al fitxer sense perill (lletres, xifres, espais i guions). */
export const isFontName = (v: unknown): v is string => typeof v === "string" && /^[\p{L}\d][\p{L}\d \-]{0,59}$/u.test(v);

/** La pila CSS d'una tipografia. Una d'importada que encara no s'ha carregat cau en una de semblant. */
export function fontStack(name: string): string {
  const f = fontInfo(name);
  if (f) {
    ensureFont(f.name);
    return f.stack;
  }
  return isFontName(name) ? `'${name}', ${serif}` : BUILTIN[0].stack;
}

/** El nom que ha de dur a Word: l'original per als equivalents (Times New Roman…), i si no el mateix. */
export const wordFontName = (name: string) => fontInfo(name)?.word ?? name;

/* ---------- Google Fonts ---------- */

export type GFont = { family: string; category: string };
type Face = { file: string; style: string; weight: string; range: string };

const styleEl = () => {
  let el = document.getElementById("custom-fonts") as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = "custom-fonts";
    document.head.appendChild(el);
  }
  return el;
};

const catOf = (c: string): FontCat => (/serif/i.test(c) && !/sans/i.test(c) ? "serif" : /display|handwriting/i.test(c) ? "display" : "sans");

/** Llegeix les tipografies importades de la biblioteca i les fa servibles (amb @font-face, perquè també surtin
 *  a l'HTML exportat i al PDF). */
export async function loadCustomFonts() {
  let list: { family: string; category: string; faces: Face[] }[] = [];
  try {
    list = JSON.parse(await api.fontsInstalled()) as typeof list;
  } catch {
    list = [];
  }
  const rules: string[] = [];
  for (const f of list) {
    for (const face of f.faces) {
      try {
        const b64 = await api.fontData(f.family, face.file);
        rules.push(`@font-face{font-family:'${f.family}';font-style:${face.style === "italic" ? "italic" : "normal"};font-weight:${/^\d{3}( \d{3})?$/.test(face.weight) ? face.weight : "400"};font-display:swap;src:url(data:font/woff2;base64,${b64}) format('woff2');${/^[U+0-9A-Fa-f?, -]+$/.test(face.range) ? `unicode-range:${face.range};` : ""}}`);
      } catch {
        /* un fitxer que falta no impedeix la resta */
      }
    }
  }
  styleEl().textContent = rules.join("\n");
  const fb = (c: FontCat) => (c === "serif" ? serif : sans);
  custom = list.filter((f) => isFontName(f.family)).map((f) => ({ name: f.family, stack: `'${f.family}', ${fb(catOf(f.category))}`, cat: catOf(f.category) }));
  listeners.forEach((l) => l());
}

let gcache: GFont[] | null = null;
/** La llista de Google Fonts (més populars primer). */
export async function googleFonts(): Promise<GFont[]> {
  if (gcache) return gcache;
  gcache = JSON.parse(await api.gfontsList()) as GFont[];
  return gcache;
}

/** Baixa una tipografia de Google Fonts a la biblioteca i la deixa a punt. */
export async function installGoogleFont(family: string) {
  await api.gfontInstall(family);
  await loadCustomFonts();
}

export async function removeCustomFont(family: string) {
  await api.fontRemove(family);
  await loadCustomFonts();
}

import { useEffect, useState } from "react";
/** Les tipografies disponibles, i es torna a dibuixar quan se n'importa o se n'esborra una. */
export function useFonts(): FontInfo[] {
  const [, bump] = useState(0);
  useEffect(() => {
    const off = onFontsChange(() => bump((n) => n + 1));
    return () => void off();
  }, []);
  return allFonts();
}
