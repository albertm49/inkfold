// Exporta una presentació a PowerPoint (.pptx) amb pptxgenjs.
// Cada zona del disseny i cada caixa lliure és un quadre de text a la mateixa posició;
// les imatges van com a imatges, i les notes de l'orador, com a notes.
import type { JSONContent } from "@tiptap/core";
import PptxGenJS from "pptxgenjs";
import { resolveAsset } from "../editor/media";
import { mdToJson } from "../editor/slideKit";
import { inkFor, layoutOf, slideSize, themeOf, type DeckCfg, type Region, type Slide } from "./slides";

/** Les tipografies de Quire Notes van dins de l'app, no a l'ordinador: al PowerPoint es posen les equivalents
 *  que hi ha a tots els Mac i Windows (amb serifa → Georgia; sense → Arial), perquè es vegi igual a tot arreu. */
export const SAFE_FONT: Record<string, string> = { Literata: "Georgia", "Source Serif 4": "Georgia", Inter: "Arial", "IBM Plex Sans": "Arial", "Instrument Sans": "Arial" };
const safe = (f: string) => SAFE_FONT[f] ?? f;

type Run = { text: string; options: Record<string, unknown> };
const hex = (c: string) => c.replace("#", "").toUpperCase().slice(0, 6);

/** Text amb format (negreta, cursiva, llistes, enllaços…) en el format de pptxgenjs. */
export function toRuns(doc: JSONContent, base: { fontSize: number; heading?: boolean; accent: string; headFont: string }): Run[] {
  const out: Run[] = [];
  const inline = (n: JSONContent, para: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
    const runs: Run[] = [];
    for (const c of n.content ?? []) {
      if (c.type === "text") {
        const o: Record<string, unknown> = { ...para, ...extra };
        for (const m of c.marks ?? []) {
          if (m.type === "bold") o.bold = true;
          else if (m.type === "italic") o.italic = true;
          else if (m.type === "strike") o.strike = "sngStrike";
          else if (m.type === "code") o.fontFace = "Courier New";
          else if (m.type === "link" && m.attrs?.href) o.hyperlink = { url: String(m.attrs.href) };
          else if (m.type === "textColor" && m.attrs?.color) o.color = hex(String(m.attrs.color));
          else if (m.type === "highlight") o.highlight = hex(String(m.attrs?.color || "#f3de9c"));
          else if (m.type === "fontSize" && Number(m.attrs?.size)) o.fontSize = Math.round(((o.fontSize as number) || base.fontSize) * Number(m.attrs!.size));
        }
        runs.push({ text: c.text ?? "", options: o });
      } else if (c.type === "hardBreak") runs.push({ text: "", options: { ...para, breakLine: true } });
    }
    if (!runs.length) runs.push({ text: "", options: { ...para, ...extra } });
    runs[runs.length - 1].options.breakLine = true;
    out.push(...runs);
  };
  const block = (n: JSONContent, level: number, list: "ul" | "ol" | null) => {
    switch (n.type) {
      case "paragraph":
        inline(n, { ...(n.attrs?.textAlign ? { align: n.attrs.textAlign === "justify" ? "justify" : n.attrs.textAlign } : {}), ...(list ? { bullet: list === "ol" ? { type: "number" } : { characterCode: "2022" }, indentLevel: level } : base.heading ? { bold: true } : {}) });
        break;
      case "heading":
        inline(n, { bold: true, fontFace: base.headFont }, { fontSize: Math.round(base.fontSize * (n.attrs?.level === 1 ? 1.5 : n.attrs?.level === 2 ? 1.3 : 1.15)) });
        break;
      case "bulletList":
      case "orderedList":
        for (const li of n.content ?? []) {
          let first = true;
          for (const c of li.content ?? []) {
            if (c.type === "bulletList" || c.type === "orderedList") block(c, level + 1, null);
            else if (first) {
              block(c, level, n.type === "orderedList" ? "ol" : "ul");
              first = false;
            } else block(c, level + 1, null);
          }
        }
        break;
      case "blockquote":
        for (const c of n.content ?? []) inline(c, { italic: true });
        break;
      case "codeBlock":
        inline(n, { fontFace: "Courier New" });
        break;
      case "image":
      case "horizontalRule":
        break;
      default:
        for (const c of n.content ?? []) block(c, level, list);
    }
  };
  for (const c of doc.content ?? []) block(c, 0, null);
  // Els paràgrafs buits del final i l'últim salt de línia sobren.
  while (out.length > 1 && !out[out.length - 1].text && out[out.length - 2].options.breakLine) out.pop();
  if (out.length) delete out[out.length - 1].options.breakLine;
  return out;
}

/** PowerPoint no sempre accepta SVG ni WebP: es passen a PNG. Torna també la mida en px. */
async function imageData(src: string): Promise<{ data: string; w: number; h: number } | null> {
  let url: string;
  try {
    url = await resolveAsset(src);
  } catch {
    return null;
  }
  const img = new Image();
  img.crossOrigin = "anonymous";
  const ok = await new Promise<boolean>((r) => {
    img.onload = () => r(true);
    img.onerror = () => r(false);
    img.src = url;
  });
  if (!ok || !img.naturalWidth) return null;
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (/^data:image\/(png|jpe?g|gif);base64,/i.test(url)) return { data: url, w, h };
  try {
    const c = document.createElement("canvas");
    const k = Math.min(1, 2400 / Math.max(w, h));
    c.width = Math.round(w * k) || 1;
    c.height = Math.round(h * k) || 1;
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toDataURL("image/png"), w, h };
  } catch {
    return null;
  }
}

function imagesIn(doc: JSONContent): string[] {
  const out: string[] = [];
  const walk = (n: JSONContent) => {
    if (n.type === "image" && n.attrs?.src) out.push(String(n.attrs.src));
    n.content?.forEach(walk);
  };
  walk(doc);
  return out;
}
const hasText = (doc: JSONContent): boolean => {
  let t = false;
  const walk = (n: JSONContent) => {
    if (n.type === "text" && n.text?.trim()) t = true;
    n.content?.forEach(walk);
  };
  walk(doc);
  return t;
};

export async function exportPptx(slides: Slide[], cfg: DeckCfg, title: string): Promise<string> {
  const t = themeOf(cfg.theme);
  const { W, H } = slideSize(cfg.ratio);
  const IN = 96;
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: "INKFOLD", width: W / IN, height: H / IN });
  pptx.layout = "INKFOLD";
  pptx.title = title;
  pptx.author = "Quire Notes";

  const place = async (s: PptxGenJS.Slide, md: string, r: Region, isTitle: boolean, fg: string, muted: string, subtle: boolean) => {
    const doc = mdToJson(md);
    const imgs = imagesIn(doc);
    const text = hasText(doc);
    let box = { x: (r.x / 100) * (W / IN), y: (r.y / 100) * (H / IN), w: (r.w / 100) * (W / IN), h: (r.h / 100) * (H / IN) };
    // Una taula sola: taula de PowerPoint.
    const tables = (doc.content ?? []).filter((n) => n.type === "table");
    if (tables.length && tables.length === (doc.content ?? []).filter((n) => n.type !== "paragraph" || n.content?.length).length) {
      const cellText = (n: JSONContent): string => (n.type === "text" ? n.text ?? "" : (n.content ?? []).map(cellText).join(n.type === "tableCell" || n.type === "tableHeader" ? "" : " "));
      for (const tb of tables) {
        const rows = (tb.content ?? []).map((row) =>
          (row.content ?? []).map((c) => ({ text: cellText(c).trim(), options: { bold: c.type === "tableHeader", fill: c.type === "tableHeader" ? { color: hex(t.accent) } : undefined, color: c.type === "tableHeader" ? hex(t.bg) : hex(fg) } })),
        );
        s.addTable(rows as PptxGenJS.TableRow[], { ...box, fontFace: safe(t.body), fontSize: Math.round(r.size * 0.6), border: { type: "solid", pt: 0.75, color: hex(muted) }, valign: "middle" });
      }
      return;
    }
    if (text) {
      const textBox = imgs.length ? { ...box, h: box.h * 0.45 } : box;
      const fontSize = Math.round(r.size * 0.75);
      s.addText(toRuns(doc, { fontSize, heading: isTitle, accent: t.accent, headFont: safe(t.head) }) as PptxGenJS.TextProps[], {
        ...textBox,
        fontFace: safe(isTitle ? t.head : t.body),
        fontSize,
        color: hex(subtle ? muted : fg),
        bold: isTitle,
        align: r.align,
        valign: r.valign,
        margin: 0,
        fit: "shrink",
        paraSpaceAfter: isTitle ? 0 : Math.round(fontSize * 0.35),
      });
      if (imgs.length) box = { ...box, y: box.y + box.h * 0.5, h: box.h * 0.5 };
    }
    // Les imatges es reparteixen en fila dins de l'espai que queda i hi caben senceres.
    const cell = box.w / Math.max(1, imgs.length);
    for (let k = 0; k < imgs.length; k++) {
      const d = await imageData(imgs[k]);
      if (!d) continue;
      const sc = Math.min(cell / d.w, box.h / d.h);
      const w = d.w * sc;
      const h = d.h * sc;
      s.addImage({ data: d.data.replace(/^data:/, ""), x: box.x + k * cell + (cell - w) / 2, y: box.y + (box.h - h) / 2, w, h });
    }
  };

  for (const sl of slides) {
    const s = pptx.addSlide();
    s.background = { color: hex(sl.bg || t.bg) };
    const L = layoutOf(sl.layout);
    const { fg, muted } = inkFor(t, sl.bg);
    // A la portada i als apartats, el subtítol va en un to més suau (com a la pantalla).
    const soft = sl.layout === "title" || sl.layout === "section";
    if (L.title && sl.title.trim()) await place(s, sl.title, L.title, true, fg, muted, false);
    if (L.body && sl.body.trim()) await place(s, sl.body, L.body, false, fg, muted, soft);
    if (L.body2 && sl.body2.trim()) await place(s, sl.body2, L.body2, false, fg, muted, false);
    for (const b of sl.boxes) if (b.md.trim()) await place(s, b.md, { x: b.x, y: b.y, w: b.w, h: b.h, size: 24, align: "left", valign: "top" }, false, fg, muted, false);
    if (sl.notes.trim()) s.addNotes(sl.notes);
  }
  const out = (await pptx.write({ outputType: "base64" })) as string;
  return cfg.transition && cfg.transition !== "none" ? withTransitions(out, cfg.transition) : out;
}

const TRANSITION_XML: Record<string, string> = {
  fade: '<p:transition spd="med"><p:fade/></p:transition>',
  slide: '<p:transition spd="med"><p:push dir="l"/></p:transition>',
  zoom: '<p:transition spd="med"><p:zoom/></p:transition>',
};

/** pptxgenjs no fa transicions: s'afegeixen a l'XML de cada diapositiva (abans de <p:timing>, <p:extLst> o del final). */
export async function withTransitions(b64: string, kind: string): Promise<string> {
  const xml = TRANSITION_XML[kind];
  if (!xml) return b64;
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(b64, { base64: true });
  for (const name of Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))) {
    let x = await zip.file(name)!.async("string");
    if (x.includes("<p:transition")) continue;
    const at = ["<p:timing", "<p:extLst", "</p:sld>"].map((t) => x.indexOf(t)).find((i) => i >= 0)!;
    x = x.slice(0, at) + xml + x.slice(at);
    zip.file(name, x);
  }
  return zip.generateAsync({ type: "base64", compression: "DEFLATE" });
}
