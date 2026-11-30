// Imatges i signatures visuals.
//
// Imatge al Markdown: una imatge estàndard sola en una línia. La mida i l'alineació, si no són
// les de per defecte, van al títol de la imatge en paraules, perquè qualsevol editor la mostri igual:
//   ![Gràfic de vendes](adjunts/vendes.png "60% · dreta")
//
// Signatura: un bloc llegible amb la imatge a dins (Obsidian mostra la imatge i les dues línies :::).
//   ::: signature name="Laia Ferrer" role="Responsable de projectes" place="Barcelona" date="2026-11-27"
//   ![Signatura](adjunts/signatura-laia-ferrer.png)
//   :::
import { Node, mergeAttributes, type MarkdownToken } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { locale, t } from "../i18n";

export type ImgAlign = "left" | "center" | "right";
const ALIGN_WORD: Record<ImgAlign, string> = { left: "esquerra", center: "centre", right: "dreta" };
const WORD_ALIGN: Record<string, ImgAlign> = { esquerra: "left", centre: "center", dreta: "right", left: "left", center: "center", right: "right" };

/* ---------- Resolució de rutes: el document diu «adjunts/foto.png», la pantalla necessita les dades ---------- */

type Resolver = (src: string) => Promise<string>;
let resolver: Resolver | null = null;
const cache = new Map<string, string>();
const waiting = new Map<string, Promise<string>>();
let cacheDoc = "";
/** Qui llegeix les imatges del disc (l'editor hi posa el backend i el document obert). */
export function setAssetResolver(doc: string, fn: Resolver | null) {
  if (doc !== cacheDoc) {
    cache.clear();
    waiting.clear();
    cacheDoc = doc;
  }
  resolver = fn;
}
/** Una imatge nova (o substituïda) ja és a la memòria: no cal tornar-la a llegir. */
export function primeAsset(src: string, data: string) {
  cache.set(src, data);
}
/** Dades d'una imatge ja llegida (per a l'exportació, que no pot esperar). */
export const cachedAsset = (src: string) => (isRemote(src) ? src : cache.get(src));
export const isRemote = (src: string) => /^(https?:|data:|blob:)/i.test(src);
export function resolveAsset(src: string): Promise<string> {
  if (!src) return Promise.reject(new Error(t("Sense imatge")));
  if (isRemote(src)) return Promise.resolve(src);
  const hit = cache.get(src);
  if (hit) return Promise.resolve(hit);
  const w = waiting.get(src);
  if (w) return w;
  if (!resolver) return Promise.reject(new Error(t("Sense biblioteca")));
  const p = resolver(src).then((d) => {
    cache.set(src, d);
    waiting.delete(src);
    return d;
  });
  p.catch(() => waiting.delete(src));
  waiting.set(src, p);
  return p;
}

/* ---------- Markdown ---------- */

/** Codifica només el que trencaria la sintaxi `![](…)`: espais i parèntesis. */
export const mdSrc = (s: string) => s.replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29");
const decodeSrc = (s: string) => {
  try {
    return isRemote(s) ? s : decodeURI(s);
  } catch {
    return s;
  }
};
const escAlt = (s: string) => s.replace(/[[\]\\]/g, (c) => "\\" + c).replace(/\n/g, " ");
const escTitle = (s: string) => s.replace(/"/g, "'");

/** Separa el títol real de la mida, l'alineació i l'ajust del text («40% · dreta · ajustat»). */
export function parseLayout(title: string | null | undefined): { title: string | null; width: number | null; align: ImgAlign; wrap: boolean } {
  const t = (title ?? "").trim();
  const parts = t.split(/\s*\|\s*/);
  const last = parts[parts.length - 1];
  const m = /^(?:(\d{1,3})\s*%)?\s*(?:·\s*)?(esquerra|centre|dreta)?(?:\s*·\s*(ajustat))?$/i.exec(last);
  if (last && m && (m[1] || m[2])) {
    const w = m[1] ? Math.max(5, Math.min(100, +m[1])) : null;
    const align = m[2] ? WORD_ALIGN[m[2].toLowerCase()] : "center";
    return { title: parts.slice(0, -1).join(" | ") || null, width: w, align, wrap: !!m[3] && align !== "center" };
  }
  return { title: t || null, width: null, align: "center", wrap: false };
}

export function layoutTitle(a: { title?: string | null; width?: number | null; align?: ImgAlign; wrap?: boolean }) {
  const side = a.align && a.align !== "center";
  const lay = [a.width && a.width < 100 ? `${a.width}%` : a.width === 100 ? "100%" : "", side ? ALIGN_WORD[a.align!] : "", side && a.wrap ? "ajustat" : ""].filter(Boolean).join(" · ");
  return [a.title || "", lay].filter(Boolean).join(" | ");
}

export function imageMarkdown(a: { src: string; alt?: string | null; title?: string | null; width?: number | null; align?: ImgAlign; wrap?: boolean }) {
  const t = layoutTitle(a);
  return `![${escAlt(a.alt || "")}](${mdSrc(a.src)}${t ? ` "${escTitle(t)}"` : ""})`;
}

const IMG_LINE = /^ {0,3}!\[((?:\\.|[^\]\\])*)\]\(\s*(<[^>\n]+>|[^\s)]+)(?:\s+"([^"\n]*)")?\s*\)[ \t]*(?:\n+|$)/;
const unescAlt = (s: string) => s.replace(/\\([[\]\\])/g, "$1");
function readImgLine(src: string) {
  const m = IMG_LINE.exec(src);
  if (!m) return null;
  const raw = m[2].startsWith("<") ? m[2].slice(1, -1) : m[2];
  return { raw: m[0], alt: unescAlt(m[1]), src: decodeSrc(raw), ...parseLayout(m[3]) };
}

/* ---------- Vista: la imatge real dins del document ---------- */

/** Pinta una imatge resolent-ne la ruta; quan carrega, avisa perquè es torni a paginar. */
function paint(img: HTMLImageElement, box: HTMLElement, src: string) {
  box.classList.remove("missing");
  box.removeAttribute("data-msg");
  resolveAsset(src)
    .then((d) => {
      if (img.dataset.src !== src) return;
      img.src = d;
    })
    .catch(() => {
      box.classList.add("missing");
      box.setAttribute("data-msg", t("No es troba la imatge: {src}", { src }));
    });
  img.dataset.src = src;
}
const onImgLoad = () => window.dispatchEvent(new Event("inkfold:media-loaded"));

export const Image = Node.create({
  name: "image",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      src: { default: "" },
      alt: { default: "" },
      title: { default: null },
      width: { default: null },
      align: { default: "center" },
      /** Text al voltant: la imatge (a l'esquerra o a la dreta) flota i el text l'envolta. */
      wrap: { default: false },
    };
  },

  parseHTML() {
    return [
      {
        tag: "figure.qimg",
        getAttrs: (el) => {
          const e = el as HTMLElement;
          const img = e.querySelector("img");
          return { src: e.dataset.src || img?.getAttribute("src") || "", alt: img?.alt || "", width: e.dataset.width ? +e.dataset.width : null, align: (e.dataset.align as ImgAlign) || "center", wrap: e.classList.contains("wrap") };
        },
      },
      {
        tag: "img[src]",
        getAttrs: (el) => {
          const e = el as HTMLImageElement;
          const src = e.getAttribute("src") || "";
          // Imatges enganxades d'una web: es queden com a enllaç. Les que venen com a dades (data:) no
          // s'accepten aquí, perquè acabarien dins del fitxer .md; s'enganxen com a fitxer (ho fa l'editor).
          return src && !src.startsWith("data:") ? { src, alt: e.alt || "", title: e.title || null } : false;
        },
      },
    ];
  },

  renderHTML({ node }) {
    const a = node.attrs;
    return [
      "figure",
      mergeAttributes({ class: `qimg al-${a.align}${a.wrap && a.align !== "center" ? " wrap" : ""}`, "data-src": a.src, "data-align": a.align, "data-width": a.width ?? undefined, style: a.width ? `--w:${a.width}%` : undefined }),
      ["img", { src: a.src, alt: a.alt, title: a.title ?? undefined }],
    ];
  },

  addNodeView() {
    return ({ node, editor, getPos }) => {
      let cur: PMNode = node;
      let selected = false;
      const box = document.createElement("figure");
      // Es pot arrossegar per moure-la a un altre lloc del text.
      box.draggable = true;
      const img = document.createElement("img");
      img.draggable = false;
      img.addEventListener("load", onImgLoad);
      // Nansa per canviar la mida arrossegant (surt quan la imatge és seleccionada).
      const handle = document.createElement("span");
      handle.className = "qimg-handle";
      handle.title = t("Arrossega per canviar la mida");
      const badge = document.createElement("span");
      badge.className = "qimg-badge";
      box.append(img, handle, badge);
      /** Posa la nansa a la cantonada inferior de la imatge (en unitats del document, també amb zoom). */
      const place = () => {
        const b = box.getBoundingClientRect();
        const r = img.getBoundingClientRect();
        const z = box.offsetWidth ? b.width / box.offsetWidth : 1;
        const right = cur.attrs.align === "right";
        handle.style.left = `${((right ? r.left : r.right) - b.left) / z - 8}px`;
        handle.style.top = `${(r.bottom - b.top) / z - 8}px`;
        handle.style.cursor = right ? "nesw-resize" : "nwse-resize";
      };
      img.addEventListener("load", () => selected && place());
      const apply = (n: PMNode) => {
        const a = n.attrs;
        box.className = `qimg al-${a.align}${a.wrap && a.align !== "center" ? " wrap" : ""}${selected ? " ProseMirror-selectednode" : ""}`;
        box.dataset.align = a.align;
        if (a.width) {
          box.style.setProperty("--w", `${a.width}%`);
          box.dataset.width = String(a.width);
        } else {
          box.style.removeProperty("--w");
          delete box.dataset.width;
        }
        img.alt = a.alt || "";
        img.title = a.title || "";
        if (img.dataset.src !== a.src) paint(img, box, a.src);
      };
      apply(node);

      handle.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const startX = e.clientX;
        const startW = img.getBoundingClientRect().width;
        const full = box.getBoundingClientRect().width || 1;
        // Centrada creix pels dos costats; a la dreta, cap a l'esquerra.
        const k = cur.attrs.align === "center" ? 2 : cur.attrs.align === "right" ? -1 : 1;
        let pct = Math.round((startW / full) * 100);
        handle.setPointerCapture(e.pointerId);
        box.classList.add("resizing");
        const move = (ev: PointerEvent) => {
          pct = Math.max(5, Math.min(100, Math.round(((startW + (ev.clientX - startX) * k) / full) * 100)));
          box.style.setProperty("--w", `${pct}%`);
          badge.textContent = `${pct} %`;
          place();
        };
        const up = () => {
          handle.removeEventListener("pointermove", move);
          handle.removeEventListener("pointerup", up);
          handle.removeEventListener("pointercancel", up);
          box.classList.remove("resizing");
          const pos = typeof getPos === "function" ? getPos() : undefined;
          if (pos == null || pct === cur.attrs.width) return;
          const tr = editor.state.tr.setNodeMarkup(pos, undefined, { ...cur.attrs, width: pct });
          editor.view.dispatch(tr);
          editor.commands.setNodeSelection(pos);
        };
        handle.addEventListener("pointermove", move);
        handle.addEventListener("pointerup", up);
        handle.addEventListener("pointercancel", up);
      });

      return {
        dom: box,
        update: (n) => {
          if (n.type !== cur.type) return false;
          cur = n;
          apply(n);
          if (selected) requestAnimationFrame(place);
          return true;
        },
        selectNode: () => {
          selected = true;
          box.classList.add("ProseMirror-selectednode");
          requestAnimationFrame(place);
        },
        deselectNode: () => {
          selected = false;
          box.classList.remove("ProseMirror-selectednode");
        },
        stopEvent: (e) => (e.target as HTMLElement).classList?.contains("qimg-handle") ?? false,
        ignoreMutation: () => true,
      };
    };
  },

  markdownTokenizer: {
    name: "image",
    level: "block",
    start: (src: string) => src.search(/^ {0,3}!\[/m),
    tokenize: (src: string) => {
      const r = readImgLine(src);
      return r ? ({ type: "image", ...r } as never) : undefined;
    },
  },
  parseMarkdown: (token: MarkdownToken) => {
    const t = token as MarkdownToken & { src?: string; alt?: string; title?: string | null; width?: number | null; align?: ImgAlign; href?: string; text?: string };
    // També arriben aquí les imatges en línia de marked (amb `href`): es tornen bloc.
    const src = t.src ?? t.href ?? "";
    const lay = t.src != null ? t : { ...parseLayout(t.title), alt: t.text ?? "" };
    return { type: "image", attrs: { src, alt: lay.alt ?? "", title: lay.title ?? null, width: lay.width ?? null, align: lay.align ?? "center", wrap: !!(lay as { wrap?: boolean }).wrap } };
  },
  renderMarkdown: (node: { attrs?: Record<string, unknown> }) => imageMarkdown(node.attrs as never),
});

/* ---------- Signatura ---------- */

export type SigAttrs = { src: string; name: string; role: string; place: string; date: string; width: number | null; align: ImgAlign };

const attr = (k: string, v: string) => (v ? ` ${k}="${v.replace(/"/g, "'")}"` : "");
function parseAttrs(s: string) {
  const out: Record<string, string> = {};
  for (const m of s.matchAll(/(\w+)=(?:"([^"]*)"|(\S+))/g)) out[m[1]] = m[2] ?? m[3];
  return out;
}

/** «27 de novembre de 2026» a partir de 2026-11-27 (en castellà i anglès, amb Intl). */
export function dateCa(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  if (!m) return iso || "";
  if (locale() !== "ca" && +m[2] >= 1 && +m[2] <= 12)
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const mesos = ["gener", "febrer", "març", "abril", "maig", "juny", "juliol", "agost", "setembre", "octubre", "novembre", "desembre"];
  const mes = mesos[+m[2] - 1];
  if (!mes) return iso;
  return `${+m[3]} ${/^[aeiouà]/.test(mes) ? "d'" : "de "}${mes} de ${m[1]}`;
}

export function sigCaption(a: Pick<SigAttrs, "name" | "role" | "place" | "date">) {
  const line2 = [a.place, dateCa(a.date)].filter(Boolean).join(", ");
  return { name: a.name, role: a.role, line2 };
}

export const Signature = Node.create({
  name: "signature",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      src: { default: "" },
      name: { default: "" },
      role: { default: "" },
      place: { default: "" },
      date: { default: "" },
      width: { default: 40 },
      align: { default: "left" },
    };
  },

  parseHTML() {
    return [{ tag: "figure.qsig", getAttrs: (el) => ({ ...(el as HTMLElement).dataset }) }];
  },

  renderHTML({ node }) {
    const a = node.attrs as SigAttrs;
    const c = sigCaption(a);
    return [
      "figure",
      { class: `qsig al-${a.align}`, "data-src": a.src, "data-name": a.name, "data-role": a.role, "data-place": a.place, "data-date": a.date, style: `--w:${a.width ?? 40}%` },
      ["img", { src: a.src, alt: a.name ? t("Signatura de {name}", { name: a.name }) : t("Signatura") }],
      ["figcaption", {}, ["b", {}, c.name], ["span", {}, c.role], ["span", {}, c.line2]],
    ];
  },

  addNodeView() {
    return ({ node }) => {
      let cur: PMNode = node;
      const box = document.createElement("figure");
      const img = document.createElement("img");
      img.draggable = false;
      img.addEventListener("load", onImgLoad);
      const cap = document.createElement("figcaption");
      box.append(img, cap);
      const apply = (n: PMNode) => {
        const a = n.attrs as SigAttrs;
        box.className = `qsig al-${a.align}`;
        box.style.setProperty("--w", `${a.width ?? 40}%`);
        img.alt = a.name ? t("Signatura de {name}", { name: a.name }) : t("Signatura");
        const c = sigCaption(a);
        cap.replaceChildren();
        for (const [tag, txt] of [["b", c.name], ["span", c.role], ["span", c.line2]] as const) {
          if (!txt) continue;
          const e = document.createElement(tag);
          e.textContent = txt;
          cap.appendChild(e);
        }
        if (img.dataset.src !== a.src) paint(img, box, a.src);
      };
      apply(node);
      return {
        dom: box,
        update: (n) => {
          if (n.type !== cur.type) return false;
          cur = n;
          apply(n);
          return true;
        },
        ignoreMutation: () => true,
      };
    };
  },

  markdownTokenizer: {
    name: "signature",
    level: "block",
    start: (src: string) => src.search(/^ {0,3}::: ?signature\b/m),
    tokenize: (src: string) => {
      const m = /^ {0,3}::: ?signature\b([^\n]*)\n([\s\S]*?)\n? {0,3}:::[ \t]*(?:\n+|$)/.exec(src);
      if (!m) return undefined;
      return { type: "signature", raw: m[0], attrsSrc: m[1], body: m[2] } as never;
    },
  },
  parseMarkdown: (token: MarkdownToken) => {
    const t = token as MarkdownToken & { attrsSrc: string; body: string };
    const a = parseAttrs(t.attrsSrc);
    const img = readImgLine(t.body.trim() + "\n");
    const w = parseInt(a.width, 10);
    return {
      type: "signature",
      attrs: { src: img?.src ?? a.src ?? "", name: a.name ?? "", role: a.role ?? "", place: a.place ?? "", date: a.date ?? "", width: w >= 5 && w <= 100 ? w : 40, align: WORD_ALIGN[a.align] ?? "left" },
    };
  },
  renderMarkdown: (node: { attrs?: Record<string, unknown> }) => {
    const a = node.attrs as unknown as SigAttrs;
    const extra = `${a.width && a.width !== 40 ? ` width=${a.width}` : ""}${a.align && a.align !== "left" ? ` align=${ALIGN_WORD[a.align]}` : ""}`;
    return `::: signature${attr("name", a.name)}${attr("role", a.role)}${attr("place", a.place)}${attr("date", a.date)}${extra}\n![Signatura](${mdSrc(a.src)})\n:::`;
  },
});
