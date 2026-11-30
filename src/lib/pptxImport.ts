// Llegeix una presentació de PowerPoint (.pptx) i la converteix en diapositives d'Inkfold.
// Del títol i dels quadres de text del disseny se'n treu el títol i el cos; la resta de quadres
// de text i les imatges passen a caixes lliures a la mateixa posició. També les notes de l'orador
// i el color de fons. Es perden les animacions, les transicions, els gràfics i les formes.
import JSZip from "jszip";
import { blankSlide, newId, slidesMarkdown, type Box, type LayoutId, type Ratio, type Slide } from "./slides";

export type PptxImage = { name: string; data: string };
export type PptxResult = { title: string; ratio: Ratio; markdown: string; images: PptxImage[]; slides: Slide[] };

const xml = (s: string) => new DOMParser().parseFromString(s.replace(/^\s*<\?xml[^>]*\?>/, "").replace(/(\s)r:(id|embed|link)=/g, "$1r-$2="), "application/xml");
const kids = (el: Element | null | undefined, name: string) => (el ? [...el.children].filter((c) => c.nodeName === name) : []);
const kid = (el: Element | null | undefined, name: string) => kids(el, name)[0] ?? null;
/** Atribut amb prefix (`r:id`, `r:embed`): en llegir l'XML es reanomenen (`r-id`), perquè alguns
 *  analitzadors perden els atributs amb un prefix declarat a l'element arrel. */
const attr = (el: Element | null | undefined, name: string) => el?.getAttribute(name.replace(":", "-")) ?? null;
const first = (el: Element | Document | null | undefined, name: string) => (el ? el.getElementsByTagName(name)[0] ?? null : null);

/** Resol una ruta relativa d'un fitxer de relacions (`../media/image1.png`) des de la carpeta del fitxer. */
function resolvePath(base: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = base.split("/").slice(0, -1);
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

async function rels(zip: JSZip, part: string): Promise<Map<string, { target: string; type: string }>> {
  const i = part.lastIndexOf("/");
  const relPath = `${part.slice(0, i)}/_rels/${part.slice(i + 1)}.rels`;
  const m = new Map<string, { target: string; type: string }>();
  const f = zip.file(relPath);
  if (!f) return m;
  const d = xml(await f.async("string"));
  for (const r of [...d.getElementsByTagName("Relationship")]) {
    const mode = r.getAttribute("TargetMode");
    const t = r.getAttribute("Target") || "";
    m.set(r.getAttribute("Id") || "", { target: mode === "External" ? t : resolvePath(part, t), type: r.getAttribute("Type") || "" });
  }
  return m;
}

/** Escapa el que el Markdown llegiria com a format. */
const esc = (t: string) => t.replace(/([\\`*_[\]<])/g, "\\$1").replace(/^(\s*)([#>+-]|\d+\.)(\s)/, "$1\\$2$3");

type Para = { text: string; lvl: number; bullet: "none" | "char" | "num" | "inherit"; align?: "center" | "right" | "justify" };

function readParas(txBody: Element | null): Para[] {
  const out: Para[] = [];
  for (const p of kids(txBody, "a:p")) {
    const pPr = kid(p, "a:pPr");
    let text = "";
    for (const c of [...p.children]) {
      if (c.nodeName === "a:r" || c.nodeName === "a:fld") {
        const t = kid(c, "a:t")?.textContent ?? "";
        if (!t) continue;
        const rPr = kid(c, "a:rPr");
        let s = esc(t);
        const lead = /^\s*/.exec(s)![0];
        const trail = /\s*$/.exec(s)![0];
        let core = s.trim();
        if (core) {
          if (rPr?.getAttribute("i") === "1") core = `*${core}*`;
          if (rPr?.getAttribute("b") === "1") core = `**${core}**`;
          // Color propi del text (només els colors escrits en hexadecimal; els del tema no).
          const col = kid(kid(rPr, "a:solidFill"), "a:srgbClr")?.getAttribute("val");
          if (col && /^[0-9a-f]{6}$/i.test(col)) core = `<span style="color:#${col.toLowerCase()}">${core}</span>`;
          const link = kid(rPr, "a:hlinkClick");
          if (attr(link, "r:id")) core = `[${core}](${"\u0000" + attr(link, "r:id")})`;
        }
        s = lead + core + trail;
        text += s;
      } else if (c.nodeName === "a:br") text += "  \n";
    }
    const bullet = pPr ? (kid(pPr, "a:buNone") ? "none" : kid(pPr, "a:buAutoNum") ? "num" : kid(pPr, "a:buChar") ? "char" : "inherit") : "inherit";
    const al = pPr?.getAttribute("algn");
    const align = al === "ctr" ? "center" : al === "r" ? "right" : al === "just" ? "justify" : undefined;
    out.push({ text: text.replace(/\*\*\*\*/g, "").replace(/\s+$/, ""), lvl: Number(pPr?.getAttribute("lvl") || 0), bullet, align });
  }
  // Treu les línies buides del principi i del final.
  while (out.length && !out[0].text.trim()) out.shift();
  while (out.length && !out[out.length - 1].text.trim()) out.pop();
  return out;
}

/** Paràgrafs → Markdown. `bulletsByDefault`: el cos d'un disseny de PowerPoint fa punts si no es diu el contrari. */
function parasToMd(ps: Para[], bulletsByDefault: boolean, alignOk = true): string {
  const lines: string[] = [];
  const many = ps.filter((p) => p.text.trim()).length > 1;
  let prevList = false;
  for (const p of ps) {
    if (!p.text.trim()) {
      prevList = false;
      lines.push("");
      continue;
    }
    const kind = p.bullet === "inherit" ? (bulletsByDefault && many ? "char" : "none") : p.bullet;
    if (kind === "none") {
      if (prevList) lines.push("");
      if (p.align && alignOk) lines.push(`::: align=${p.align}`, p.text.trim(), ":::", "");
      else lines.push(p.text.trim(), "");
      prevList = false;
    } else {
      lines.push(`${"   ".repeat(Math.min(p.lvl, 4))}${kind === "num" ? "1." : "-"} ${p.text.trim()}`);
      prevList = true;
    }
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

type Xfrm = { x: number; y: number; w: number; h: number };
function readXfrm(el: Element | null): Xfrm | null {
  const x = first(el, "a:xfrm");
  const off = kid(x, "a:off");
  const ext = kid(x, "a:ext");
  if (!off || !ext) return null;
  return { x: +(off.getAttribute("x") || 0), y: +(off.getAttribute("y") || 0), w: +(ext.getAttribute("cx") || 0), h: +(ext.getAttribute("cy") || 0) };
}

type Ph = { type: string; idx: string };
function phOf(sp: Element): Ph | null {
  const nv = kid(sp, "p:nvSpPr") || kid(sp, "p:nvPicPr") || kid(sp, "p:nvGraphicFramePr");
  const ph = first(kid(nv, "p:nvPr"), "p:ph");
  if (!ph) return null;
  return { type: ph.getAttribute("type") || "body", idx: ph.getAttribute("idx") || "" };
}

/** Posició d'un marcador que no en porta: la del disseny (slideLayout) o la de la plantilla (slideMaster). */
function phXfrm(layouts: Document[], ph: Ph): Xfrm | null {
  for (const d of layouts) {
    for (const sp of [...d.getElementsByTagName("p:sp")]) {
      const p = phOf(sp);
      if (!p) continue;
      const same = (ph.idx && p.idx === ph.idx) || p.type === ph.type || (ph.type === "ctrTitle" && p.type === "title") || (ph.type === "subTitle" && p.type === "body");
      if (same) {
        const x = readXfrm(kid(sp, "p:spPr"));
        if (x) return x;
      }
    }
  }
  return null;
}

function bgOf(d: Document | null): string | undefined {
  const bg = first(d, "p:bg");
  const c = first(first(bg, "a:solidFill"), "a:srgbClr");
  const v = c?.getAttribute("val");
  return v && /^[0-9a-f]{6}$/i.test(v) ? `#${v.toUpperCase()}` : undefined;
}

const TITLE = new Set(["title", "ctrTitle"]);
const BODY = new Set(["body", "obj", "subTitle"]);
const SKIP = new Set(["dt", "ftr", "sldNum", "hdr", "sldImg"]);

export async function pptxToSlides(buf: ArrayBuffer): Promise<PptxResult> {
  const zip = await JSZip.loadAsync(buf);
  const presPart = "ppt/presentation.xml";
  const pres = xml((await zip.file(presPart)?.async("string")) ?? "");
  const sz = first(pres, "p:sldSz");
  const SW = +(sz?.getAttribute("cx") || 12192000);
  const SH = +(sz?.getAttribute("cy") || 6858000);
  const ratio: Ratio = SW / SH < 1.55 ? "4:3" : "16:9";
  const presRels = await rels(zip, presPart);
  const order = [...pres.getElementsByTagName("p:sldId")].map((e) => presRels.get(attr(e, "r:id") || "")?.target).filter((t): t is string => !!t);

  const images: PptxImage[] = [];
  const mediaIdx = new Map<string, number>();
  const pct = (v: number, of: number) => Math.round((v / of) * 1000) / 10;

  const slides: Slide[] = [];
  let docTitle = "";
  for (const part of order) {
    const f = zip.file(part);
    if (!f) continue;
    const d = xml(await f.async("string"));
    const r = await rels(zip, part);
    const layoutPart = [...r.values()].find((x) => x.type.endsWith("/slideLayout"))?.target;
    const layoutDocs: Document[] = [];
    let layoutType = "";
    let bg = bgOf(d);
    if (layoutPart && zip.file(layoutPart)) {
      const ld = xml(await zip.file(layoutPart)!.async("string"));
      layoutDocs.push(ld);
      layoutType = first(ld, "p:sldLayout")?.getAttribute("type") || "";
      const masterPart = [...(await rels(zip, layoutPart)).values()].find((x) => x.type.endsWith("/slideMaster"))?.target;
      if (masterPart && zip.file(masterPart)) {
        const md = xml(await zip.file(masterPart)!.async("string"));
        layoutDocs.push(md);
        bg ??= bgOf(ld) ?? bgOf(md);
      }
    }

    const s: Slide = blankSlide("content");
    let ctr = false;
    const bodies: { x: number; md: string }[] = [];
    const pics: { src: string; xf: Xfrm | null }[] = [];
    const texts: { md: string; xf: Xfrm }[] = [];
    const link = (md: string) => md.replace(/\u0000([\w-]+)/g, (_, id: string) => (r.get(id)?.target || "").replace(/\)/g, "%29"));

    const visit = async (el: Element, grp: ((x: Xfrm) => Xfrm) | null): Promise<void> => {
      for (const c of [...el.children]) {
        if (c.nodeName === "p:grpSp") {
          // Un grup té el seu propi sistema de coordenades: es passa al de la diapositiva.
          const gx = first(kid(c, "p:grpSpPr"), "a:xfrm");
          const off = kid(gx, "a:off");
          const ext = kid(gx, "a:ext");
          const cho = kid(gx, "a:chOff");
          const che = kid(gx, "a:chExt");
          const map =
            off && ext && cho && che
              ? (x: Xfrm): Xfrm => {
                  const kx = +(ext.getAttribute("cx") || 1) / (+(che.getAttribute("cx") || 1) || 1);
                  const ky = +(ext.getAttribute("cy") || 1) / (+(che.getAttribute("cy") || 1) || 1);
                  const o = { x: +(off.getAttribute("x") || 0) + (x.x - +(cho.getAttribute("x") || 0)) * kx, y: +(off.getAttribute("y") || 0) + (x.y - +(cho.getAttribute("y") || 0)) * ky, w: x.w * kx, h: x.h * ky };
                  return grp ? grp(o) : o;
                }
              : grp;
          await visit(c, map);
        } else if (c.nodeName === "p:sp") {
          const ph = phOf(c);
          if (ph && SKIP.has(ph.type)) continue;
          const paras = readParas(kid(c, "p:txBody"));
          if (!paras.some((p) => p.text.trim())) continue;
          let xf = readXfrm(kid(c, "p:spPr")) ?? (ph ? phXfrm(layoutDocs, ph) : null);
          if (xf && grp) xf = grp(xf);
          if (ph && TITLE.has(ph.type) && !s.title) {
            s.title = paras.map((p) => p.text.trim()).filter(Boolean).join(" ").replace(/\s+/g, " ").replace(/^\*\*(.*)\*\*$/, "$1");
            if (ph.type === "ctrTitle") ctr = true;
          } else if (ph && (BODY.has(ph.type) || !ph.type)) {
            bodies.push({ x: xf?.x ?? bodies.length, md: link(parasToMd(paras, ph.type !== "subTitle")) });
          } else if (xf) texts.push({ md: link(parasToMd(paras, false)), xf });
          else bodies.push({ x: bodies.length, md: link(parasToMd(paras, false)) });
        } else if (c.nodeName === "p:pic") {
          const id = attr(first(kid(c, "p:blipFill"), "a:blip"), "r:embed");
          const target = id ? r.get(id)?.target : undefined;
          if (!target || !zip.file(target)) continue;
          let n = mediaIdx.get(target);
          if (n == null) {
            const ext = (target.split(".").pop() || "png").toLowerCase();
            if (!["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "tif", "tiff"].includes(ext)) continue;
            n = images.length + 1;
            images.push({ name: `diapositiva-${n}.${ext === "jpeg" ? "jpg" : ext}`, data: await zip.file(target)!.async("base64") });
            mediaIdx.set(target, n);
          }
          let xf = readXfrm(kid(c, "p:spPr"));
          if (xf && grp) xf = grp(xf);
          pics.push({ src: `inkfold-img:${n}`, xf });
        } else if (c.nodeName === "p:graphicFrame") {
          // Taules: el text de cada cel·la, fila a fila.
          const rows = [...c.getElementsByTagName("a:tr")].map((tr) => [...tr.getElementsByTagName("a:tc")].map((tc) => [...tc.getElementsByTagName("a:t")].map((t) => t.textContent).join(" ").replace(/\|/g, "\\|").trim()));
          if (!rows.length) continue;
          const cols = Math.max(...rows.map((x) => x.length));
          const line = (x: string[]) => `| ${[...x, ...Array(cols - x.length).fill("")].join(" | ")} |`;
          const md = [line(rows[0]), `| ${Array(cols).fill("---").join(" | ")} |`, ...rows.slice(1).map(line)].join("\n");
          let xf = (() => {
            const x = kid(c, "p:xfrm");
            const off = kid(x, "a:off");
            const ext = kid(x, "a:ext");
            return off && ext ? { x: +(off.getAttribute("x") || 0), y: +(off.getAttribute("y") || 0), w: +(ext.getAttribute("cx") || 0), h: +(ext.getAttribute("cy") || 0) } : null;
          })();
          if (xf && grp) xf = grp(xf);
          if (xf) texts.push({ md, xf });
          else bodies.push({ x: bodies.length, md });
        }
      }
    };
    await visit(first(d, "p:spTree") ?? d.documentElement, null);

    bodies.sort((a, b) => a.x - b.x);
    const filled = bodies.filter((b) => b.md.trim());
    let layout: LayoutId;
    if (ctr || layoutType === "title") layout = "title";
    else if (layoutType === "secHead") layout = "section";
    else if (filled.length >= 2) layout = "two";
    else if (!filled.length && pics.length === 1 && !texts.length) layout = s.title ? "image" : "blank";
    else if (!filled.length && !s.title) layout = "blank";
    else layout = "content";
    s.layout = layout;
    if (layout === "two") {
      s.body = filled[0].md;
      s.body2 = filled.slice(1).map((b) => b.md).join("\n\n");
    } else s.body = filled.map((b) => b.md).join("\n\n");
    if (layout === "image") {
      s.body = `![](${pics[0].src})`;
      pics.length = 0;
    }
    const boxes: Box[] = [];
    for (const p of pics) {
      const xf = p.xf ?? { x: SW * 0.25, y: SH * 0.25, w: SW * 0.5, h: SH * 0.5 };
      boxes.push({ id: newId(), x: pct(xf.x, SW), y: pct(xf.y, SH), w: Math.max(3, pct(xf.w, SW)), h: Math.max(3, pct(xf.h, SH)), md: `![](${p.src})` });
    }
    for (const t of texts) boxes.push({ id: newId(), x: pct(t.xf.x, SW), y: pct(t.xf.y, SH), w: Math.max(3, pct(t.xf.w, SW)), h: Math.max(3, pct(t.xf.h, SH)), md: t.md });
    s.boxes = boxes;
    if (bg) s.bg = bg;

    // Notes de l'orador.
    const notesPart = [...r.values()].find((x) => x.type.endsWith("/notesSlide"))?.target;
    if (notesPart && zip.file(notesPart)) {
      const nd = xml(await zip.file(notesPart)!.async("string"));
      const parts: string[] = [];
      for (const sp of [...nd.getElementsByTagName("p:sp")]) {
        const ph = phOf(sp);
        if (ph?.type !== "body") continue;
        parts.push(
          readParas(kid(sp, "p:txBody"))
            .map((p) => p.text.replace(/<[^>]+>/g, "").replace(/\\([\\`*_[\]<#>+-])/g, "$1").replace(/\*\*|\*/g, ""))
            .join("\n")
            .trim(),
        );
      }
      s.notes = parts.filter(Boolean).join("\n\n");
    }
    if (!docTitle && s.title) docTitle = s.title.replace(/[*\\]/g, "");
    slides.push(s);
  }
  if (!slides.length) throw new Error("La presentació no té cap diapositiva");
  const core = zip.file("docProps/core.xml");
  const coreTitle = core ? first(xml(await core.async("string")), "dc:title")?.textContent?.trim() : "";
  return { title: coreTitle || docTitle, ratio, images, slides, markdown: slidesMarkdown(slides) };
}

/** Posa les rutes de les imatges desades en lloc de les marques `inkfold-img:n`. */
export function placeSlideImages(md: string, paths: string[]) {
  return md.replace(/inkfold-img:(\d+)/g, (m, n) => {
    const p = paths[+n - 1];
    return p ? p.replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29") : m;
  });
}
