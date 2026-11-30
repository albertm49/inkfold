// Presentacions: un document .md amb `kind: slides` al frontmatter.
// Cada diapositiva va separada per una línia `---` i es pot llegir a Obsidian o a GitHub:
//
//   <!-- layout: two -->
//
//   ## Per què?
//
//   - Tot en local
//
//   ::: col
//   ![](adjunts/logo.png)
//   :::
//
//   ::: box x=10 y=70 w=30 h=12
//   Una caixa lliure (posició i mida en % de la diapositiva)
//   :::
//
//   ::: notes
//   Notes de l'orador
//   :::
//
// El primer títol (# o ##) és el títol de la diapositiva; la resta és el cos.
// El disseny (layout) decideix on va cada cosa; les caixes lliures van on les deixes.
import { escapeFree, unescapeFree } from "../editor/freebox";
import { t } from "../i18n";

export type LayoutId = "title" | "section" | "content" | "two" | "image" | "blank";
export type Box = { id: string; x: number; y: number; w: number; h: number; md: string };
export type Slide = { id: string; layout: LayoutId; title: string; body: string; body2: string; notes: string; boxes: Box[]; bg?: string };
export type Ratio = "16:9" | "4:3";
export type Transition = "none" | "fade" | "slide" | "zoom";
export const TRANSITIONS: [Transition, string][] = [
  ["none", t("Cap")],
  ["fade", t("Fosa")],
  ["slide", t("Desplaça")],
  ["zoom", t("Apropa")],
];
export type DeckCfg = { theme: string; ratio: Ratio; transition: Transition };

export const newId = () => Math.random().toString(36).slice(2, 10);

/* ---------- Dissenys ---------- */

/** Una zona de la diapositiva, en % de l'amplada i l'alçada. `size`: mida de la lletra en px sobre una diapositiva de 1.280 px d'ample. */
export type Region = { x: number; y: number; w: number; h: number; size: number; align: "left" | "center"; valign: "top" | "middle" | "bottom" };
export type LayoutDef = { id: LayoutId; name: string; title?: Region; body?: Region; body2?: Region };

const R = (x: number, y: number, w: number, h: number, size: number, align: Region["align"] = "left", valign: Region["valign"] = "top"): Region => ({ x, y, w, h, size, align, valign });

export const LAYOUTS: LayoutDef[] = [
  { id: "title", name: t("Portada"), title: R(8, 26, 84, 28, 64, "center", "bottom"), body: R(12, 57, 76, 22, 28, "center") },
  { id: "section", name: t("Apartat"), title: R(8, 34, 84, 24, 56, "left", "bottom"), body: R(8, 61, 84, 20, 26) },
  { id: "content", name: t("Títol i text"), title: R(6, 6, 88, 14, 42, "left", "middle"), body: R(6, 24, 88, 68, 26) },
  { id: "two", name: t("Dues columnes"), title: R(6, 6, 88, 14, 42, "left", "middle"), body: R(6, 24, 42.5, 68, 24), body2: R(51.5, 24, 42.5, 68, 24) },
  { id: "image", name: t("Imatge gran"), title: R(6, 4, 88, 12, 36, "left", "middle"), body: R(6, 18, 88, 77, 24, "center", "middle") },
  { id: "blank", name: t("En blanc") },
];
export const layoutOf = (id: string) => LAYOUTS.find((l) => l.id === id) || LAYOUTS[2];

/* ---------- Temes ---------- */

export type Theme = { id: string; name: string; bg: string; fg: string; accent: string; muted: string; head: string; body: string };

export const THEMES: Theme[] = [
  { id: "paper", name: t("Paper"), bg: "#FBF8F2", fg: "#2C2721", accent: "#47705F", muted: "#7A7166", head: "Literata", body: "Inter" },
  { id: "verd", name: t("Verd"), bg: "#47705F", fg: "#F7F3EA", accent: "#E8C77A", muted: "#CFDCD3", head: "Literata", body: "Inter" },
  { id: "nit", name: t("Nit"), bg: "#1E2225", fg: "#ECE8E1", accent: "#8FB8A3", muted: "#9AA19D", head: "Instrument Sans", body: "Inter" },
  { id: "tinta", name: t("Tinta"), bg: "#FFFFFF", fg: "#1A1A1A", accent: "#B06C62", muted: "#6E6A66", head: "Instrument Sans", body: "IBM Plex Sans" },
  { id: "mar", name: t("Mar"), bg: "#EEF2F6", fg: "#1F2A37", accent: "#5F7896", muted: "#66717E", head: "Source Serif 4", body: "IBM Plex Sans" },
  { id: "terra", name: t("Terra"), bg: "#F3E7DA", fg: "#3A2A20", accent: "#B5673A", muted: "#7D6656", head: "Source Serif 4", body: "Inter" },
  { id: "pissarra", name: t("Pissarra"), bg: "#2E3B36", fg: "#EEF0EA", accent: "#E3C36B", muted: "#AEB8B1", head: "Literata", body: "IBM Plex Sans" },
  { id: "tinta-blava", name: t("Tinta blava"), bg: "#1F2A44", fg: "#F2F4F8", accent: "#7FB2E5", muted: "#A9B4C8", head: "Instrument Sans", body: "Inter" },
  { id: "lila", name: t("Lila"), bg: "#F4F0F7", fg: "#2E2433", accent: "#8A6E93", muted: "#6F6475", head: "Literata", body: "Instrument Sans" },
];
export const themeOf = (id: string | undefined) => THEMES.find((t) => t.id === id) || THEMES[0];

/** Luminància relativa (WCAG), de 0 (negre) a 1 (blanc). */
const lum = (hex: string) => {
  const h = hex.replace("#", "");
  const f = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(f.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** Contrast WCAG entre dos colors (1 a 21). El text gran d'una diapositiva es llegeix bé a partir de 4,5. */
export const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
const LIGHT = { fg: "#F7F3EA", muted: "#D9D3C8" };
const DARK = { fg: "#2C2721", muted: "#6F6457" };

/** Colors del text d'una diapositiva: els del tema si es llegeixen bé sobre el fons propi; si no, clars o foscos
 *  (els que hi facin més contrast). */
export function inkFor(t: Theme, bg?: string): { fg: string; muted: string } {
  if (!bg) return { fg: t.fg, muted: t.muted };
  if (contrast(t.fg, bg) >= 4.5) return { fg: t.fg, muted: t.muted };
  return contrast(LIGHT.fg, bg) >= contrast(DARK.fg, bg) ? LIGHT : DARK;
}

/** Un fons on el text es llegeixi bé: si cap color de text no hi fa prou contrast (els tons mitjans), s'enfosqueix
 *  o s'aclareix a poc a poc fins que n'hi fa. */
export function readableBg(bg: string): string {
  const h = bg.replace("#", "");
  let [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const toHex = () => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
  const darker = contrast(LIGHT.fg, toHex()) >= contrast(DARK.fg, toHex());
  for (let k = 0; k < 20 && Math.max(contrast(LIGHT.fg, toHex()), contrast(DARK.fg, toHex())) < 4.5; k++) {
    [r, g, b] = [r, g, b].map((v) => (darker ? v * 0.9 : v + (255 - v) * 0.15));
  }
  return toHex();
}

/** Mida lògica de la diapositiva (px): tot es dibuixa així i s'escala. */
export const slideSize = (r: Ratio) => (r === "4:3" ? { W: 960, H: 720 } : { W: 1280, H: 720 });

export function readCfg(raw: unknown): DeckCfg {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const tr = TRANSITIONS.find(([t]) => t === o.transition)?.[0] ?? "none";
  return { theme: themeOf(String(o.theme ?? "")).id, ratio: o.ratio === "4:3" ? "4:3" : "16:9", transition: tr };
}

/* ---------- Markdown → diapositives ---------- */

const FENCE = /^\s*(```|~~~)/;
const OPEN = /^:::\s*(\S.*)$/;
const CLOSE = /^:::\s*$/;

/** Parteix el cos en diapositives per les línies `---` (fora de blocs de codi i de blocs `:::`). */
function splitSlides(body: string): string[] {
  const out: string[][] = [[]];
  let fence = false;
  let depth = 0;
  for (const line of body.replace(/\r\n/g, "\n").split("\n")) {
    if (FENCE.test(line)) fence = !fence;
    else if (!fence && OPEN.test(line)) depth++;
    else if (!fence && CLOSE.test(line) && depth > 0) depth--;
    if (!fence && depth === 0 && /^---\s*$/.test(line)) {
      out.push([]);
      continue;
    }
    out[out.length - 1].push(line);
  }
  const chunks = out.map((l) => l.join("\n"));
  // Un `---` just al principi no fa una diapositiva buida.
  if (chunks.length > 1 && !chunks[0].trim()) chunks.shift();
  return chunks;
}

const num = (v: string | undefined, d: number) => {
  const n = parseFloat(v ?? "");
  return Number.isFinite(n) ? Math.min(100, Math.max(-20, n)) : d;
};

export function parseSlide(src: string, index: number): Slide {
  const s: Slide = { id: newId(), layout: "content", title: "", body: "", body2: "", notes: "", boxes: [] };
  let explicit = false;
  // Directives en comentaris HTML (no es veuen a Obsidian ni a GitHub).
  let text = src.replace(/^[ \t]*<!--\s*(layout|bg)\s*:\s*([^>]*?)\s*-->[ \t]*\n?/gm, (_, k: string, v: string) => {
    if (k === "layout" && LAYOUTS.some((l) => l.id === v)) {
      s.layout = v as LayoutId;
      explicit = true;
    } else if (k === "bg" && /^#[0-9a-f]{3,8}$/i.test(v)) s.bg = v;
    return "";
  });
  // Blocs propis de primer nivell: col, box i notes.
  const lines = text.split("\n");
  const keep: string[] = [];
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (FENCE.test(line)) fence = !fence;
    const m = !fence ? /^:::\s*(col|notes|box)\b(.*)$/.exec(line) : null;
    if (!m) {
      keep.push(line);
      continue;
    }
    const inner: string[] = [];
    let depth = 0;
    let f2 = false;
    let j = i + 1;
    for (; j < lines.length; j++) {
      const l = lines[j];
      if (FENCE.test(l)) f2 = !f2;
      if (!f2 && OPEN.test(l)) depth++;
      else if (!f2 && CLOSE.test(l)) {
        if (depth === 0) break;
        depth--;
      }
      inner.push(l);
    }
    i = j;
    const content = unescapeFree(inner.join("\n")).trim();
    if (m[1] === "col") s.body2 = content;
    else if (m[1] === "notes") s.notes = content;
    else {
      const kv: Record<string, string> = {};
      for (const a of m[2].matchAll(/(\w+)=("([^"]*)"|\S+)/g)) kv[a[1]] = a[3] ?? a[2];
      s.boxes.push({ id: newId(), x: num(kv.x, 10), y: num(kv.y, 10), w: Math.max(3, num(kv.w, 30)), h: Math.max(3, num(kv.h, 15)), md: content });
    }
  }
  text = keep.join("\n").trim();
  const t = /^(#{1,2})[ \t]+(.*?)[ \t#]*$/m.exec(text.split("\n")[0] ?? "");
  if (t) {
    s.title = t[2];
    text = text.split("\n").slice(1).join("\n").trim();
    // Sense disseny escrit: la primera diapositiva amb un # és la portada.
    if (!explicit && index === 0 && t[1] === "#") s.layout = "title";
  }
  s.body = text;
  return s;
}

export function parseSlides(body: string): Slide[] {
  const chunks = splitSlides(body);
  const slides = chunks.map((c, i) => parseSlide(c, i));
  return slides.length ? slides : [blankSlide("title")];
}

/* ---------- Diapositives → Markdown ---------- */

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Escapa els `:::` que tancarien un bloc que no s'ha obert (dins d'un bloc, tancarien el bloc de fora). */
function balance(t: string) {
  let depth = 0;
  let fence = false;
  return t
    .split("\n")
    .map((l) => {
      if (FENCE.test(l)) fence = !fence;
      if (fence) return l;
      if (OPEN.test(l)) depth++;
      else if (CLOSE.test(l)) {
        if (depth === 0) return "\\" + l;
        depth--;
      }
      return l;
    })
    .concat(fence ? ["```"] : [], Array(depth).fill(":::"))
    .join("\n");
}

export function slideMarkdown(s: Slide): string {
  const parts: string[] = [];
  const dir: string[] = [];
  if (s.layout !== "content") dir.push(`<!-- layout: ${s.layout} -->`);
  if (s.bg) dir.push(`<!-- bg: ${s.bg} -->`);
  if (dir.length) parts.push(dir.join("\n"));
  if (s.title.trim()) parts.push(`${s.layout === "title" || s.layout === "section" ? "#" : "##"} ${s.title.replace(/\n+/g, " ").trim()}`);
  // Un `---` sol dins del cos partiria la diapositiva: es fa servir `***`, que és el mateix separador.
  const safe = (t: string) => {
    let fence = false;
    return t
      .split("\n")
      .map((l) => {
        if (FENCE.test(l)) fence = !fence;
        return !fence && /^---\s*$/.test(l) ? "***" : l;
      })
      .join("\n");
  };
  if (s.body.trim()) parts.push(safe(s.body.trim()));
  // El contingut dels blocs va tal qual: els blocs de dins (`::: align=…` … `:::`) queden equilibrats
  // i es llegeixen comptant la profunditat. Només s'escapa un `:::` solt que no tancaria res.
  if (s.body2.trim()) parts.push(`::: col\n${balance(s.body2.trim())}\n:::`);
  for (const b of s.boxes) parts.push(`::: box x=${r1(b.x)} y=${r1(b.y)} w=${r1(b.w)} h=${r1(b.h)}\n${balance(b.md.trim())}\n:::`);
  if (s.notes.trim()) parts.push(`::: notes\n${escapeFree(s.notes.trim())}\n:::`);
  return parts.join("\n\n");
}

export const slidesMarkdown = (slides: Slide[]) => slides.map(slideMarkdown).join("\n\n---\n\n");

/* ---------- Diapositives noves ---------- */

export function blankSlide(layout: LayoutId = "content"): Slide {
  return { id: newId(), layout, title: "", body: "", body2: "", notes: "", boxes: [] };
}

export const SAMPLE_SLIDES = (title: string) =>
  slidesMarkdown([
    { ...blankSlide("title"), title, body: t("Subtítol o nom de l'autor") },
    { ...blankSlide("content"), title: t("Primer punt"), body: "- " + t("Una idea") + "\n- " + t("Una altra idea") },
  ]);

/** El text pla d'un tros de Markdown (per a miniatures, cerca i títols). */
export const plain = (md: string) =>
  md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`#>~]/g, "")
    .replace(/^\s*[-+]\s+/gm, "")
    .trim();

/** Desfer un canvi d'estructura: torna l'ordre, les diapositives, els dissenys, els fons i les caixes
 *  de la còpia `snap`, però conserva el text escrit després a les diapositives i caixes que encara hi són
 *  (el text té el seu propi desfer, dins de cada quadre). */
export function restoreStructure(snap: Slide[], current: Slide[]): Slide[] {
  const now = new Map(current.map((s) => [s.id, s]));
  return snap.map((s) => {
    const c = now.get(s.id);
    if (!c) return s;
    const boxText = new Map(c.boxes.map((b) => [b.id, b.md]));
    return { ...s, title: c.title, body: c.body, body2: c.body2, notes: c.notes, boxes: s.boxes.map((b) => (boxText.has(b.id) ? { ...b, md: boxText.get(b.id)! } : b)) };
  });
}
