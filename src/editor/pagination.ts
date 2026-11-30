// Vista de pàgina sobre el mateix editor: uns espais (decoracions, no contingut) empenyen
// cada bloc al full que li toca. El document i el Markdown no canvien gens.
import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { MeasuredBlock } from "../lib/page";
import { t } from "../i18n";

/** Espai entre fulls. `inline`: dins d'un paràgraf partit (es dibuixa com a salt de línia alt). */
export type Spacer = { pos: number; height: number; manual: boolean; breakPos: number | null; inline?: boolean; inList?: boolean; row?: boolean };

/** Columnes de diari: un bloc (o un tros d'un paràgraf, `inline`) es desplaça fins a la seva columna. */
export type Shift = { from: number; to: number; dx: number; dy: number; kind: "node" | "inline" };

const key = new PluginKey<DecorationSet>("pagination");

export const Pagination = Extension.create({
  name: "pagination",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, set) {
            const m = tr.getMeta(key) as DecorationSet | undefined;
            if (m) return m;
            return set.map(tr.mapping, tr.doc);
          },
        },
        props: { decorations: (s) => key.getState(s) },
      }),
    ];
  },
});

let spacerSig: string | null = null;

/** Posa (o treu, amb una llista buida) els espais entre fulls. Només despatxa si han canviat. */
export function setSpacers(editor: Editor, spacers: Spacer[], onRemoveBreak: (pos: number) => void, shifts: Shift[] = []) {
  const sig =
    spacers.map((s) => `${s.pos}:${s.height.toFixed(2)}:${s.manual ? 1 : 0}:${s.inline ? "i" : s.inList ? "l" : s.row ? "r" : "b"}`).join("|") +
    "#" +
    shifts.map((x) => `${x.from}-${x.to}:${x.dx.toFixed(1)},${x.dy.toFixed(1)}${x.kind[0]}`).join("|");
  if (sig === spacerSig) return;
  spacerSig = sig;
  const doc = editor.view.state.doc;
  // Taules partides: la fila que passa de full rep espai a dalt de cada cel·la (la capçalera repetida s'hi dibuixa a sobre).
  const rowDecos: Decoration[] = [];
  for (const s of spacers) {
    if (!s.row) continue;
    const row = doc.nodeAt(s.pos);
    if (!row || row.type.name !== "tableRow") continue;
    row.forEach((cell, off) => {
      const from = s.pos + 1 + off;
      rowDecos.push(Decoration.node(from, from + cell.nodeSize, { class: "pg-rowcut", style: `--cut: ${s.height}px` }));
    });
  }
  const decos = spacers.filter((s) => !s.row).map((s) =>
    Decoration.widget(
      s.pos,
      () => {
        if (s.inline || s.inList) {
          // Tall dins d'un paràgraf (entre línies) o d'una llista (entre elements).
          const sp = document.createElement(s.inline ? "span" : "div");
          sp.className = "pg-split";
          sp.contentEditable = "false";
          sp.style.height = `${s.height}px`;
          return sp;
        }
        const el = document.createElement("div");
        el.className = "pg-spacer";
        el.contentEditable = "false";
        el.style.height = `${s.height}px`;
        if (s.manual && s.breakPos != null) {
          const mk = document.createElement("div");
          mk.className = "pb-mark";
          mk.innerHTML =
            `<span>${t("Salt de pàgina manual")}</span><button type="button" title="${t("Elimina el salt de pàgina")}" aria-label="${t("Elimina el salt de pàgina")}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg></button>`;
          const bp = s.breakPos;
          mk.querySelector("button")!.addEventListener("mousedown", (e) => {
            e.preventDefault();
            onRemoveBreak(bp);
          });
          el.appendChild(mk);
        }
        return el;
      },
      { side: -1, key: `sp-${s.pos}-${s.height.toFixed(2)}-${s.manual}-${s.inline ? "i" : s.inList ? "l" : "b"}`, ignoreSelection: true },
    ),
  );
  const shiftDecos = shifts.flatMap((x) => {
    const attrs = { class: "pg-off", style: `position: relative; left: ${x.dx.toFixed(2)}px; top: ${x.dy.toFixed(2)}px` };
    if (x.to > doc.content.size || x.from >= x.to) return [];
    return [x.kind === "inline" ? Decoration.inline(x.from, x.to, attrs) : Decoration.node(x.from, x.to, attrs)];
  });
  const tr = editor.view.state.tr.setMeta(key, DecorationSet.create(doc, [...decos, ...rowDecos, ...shiftDecos]));
  tr.setMeta("addToHistory", false);
  editor.view.dispatch(tr);
}

export function resetSpacerCache() {
  spacerSig = null;
}

/** On comença una línia o un element: un punt de la pantalla (paràgrafs) o una posició del document (llistes). */
export type LineAnchor = { x: number; y: number } | { pos: number; row?: boolean } | { inner: number };

export type Measured = {
  blocks: MeasuredBlock[];
  positions: number[];
  /** Posició de cada bloc respecte del primer full, sense l'espai que ara té just a sobre. */
  tops: number[];
  /** Alçada de l'espai que ara té just a sobre (0 si no en té). */
  oldSpacer: number[];
  /** Alçada total dels talls que ara té a dins (paràgrafs i llistes partits). */
  oldSplit: number[];
  /** Inici de cada línia o element dels blocs que es poden partir. */
  anchors: (LineAnchor[] | null)[];
};

type R = { top: number; bottom: number; left: number };

/** Talls actuals dins d'un element: on són i quant ocupen (en coordenades de pantalla). */
function splitsInside(el: HTMLElement) {
  return [...el.querySelectorAll<HTMLElement>(":scope .pg-split")].map((x) => {
    const r = x.getBoundingClientRect();
    return { top: r.top, h: r.height };
  });
}
const shiftAbove = (y: number, cuts: { top: number; h: number }[]) => cuts.reduce((a, c) => (c.top <= y + 0.5 ? a + c.h : a), 0);

/** Línies d'un paràgraf, a partir dels rectangles del text. */
function textLines(el: HTMLElement): R[] {
  const rects: DOMRect[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) rects.push(r);
  }
  rects.sort((a, b) => a.top - b.top || a.left - b.left);
  const lines: R[] = [];
  for (const r of rects) {
    const last = lines[lines.length - 1];
    if (last && r.top < last.bottom - 2) {
      last.bottom = Math.max(last.bottom, r.bottom);
      if (r.left < last.left) last.left = r.left;
    } else lines.push({ top: r.top, bottom: r.bottom, left: r.left });
  }
  return lines;
}

/** Mesura els blocs de primer nivell tal com es veuen ara, en px sense zoom.
 *  `origin` és l'element on comença el primer full i `scale`, el zoom aplicat. */
export function measureBlocks(editor: Editor, origin: HTMLElement, scale: number): Measured | null {
  const dom = editor.view.dom as HTMLElement;
  const kids = [...dom.children] as HTMLElement[];
  const doc = editor.state.doc;
  // Alçades amb decimals: offsetHeight arrodoneix i l'error s'acumularia pàgina rere pàgina.
  const oy = origin.getBoundingClientRect().top;
  const out: Measured = { blocks: [], positions: [], tops: [], oldSpacer: [], oldSplit: [], anchors: [] };
  let pendingSp = 0;
  let i = 0;
  const nodes: { type: string; offset: number; node: import("@tiptap/pm/model").Node }[] = [];
  doc.forEach((node, offset) => nodes.push({ type: node.type.name, offset, node }));
  for (const el of kids) {
    if (el.classList.contains("pg-spacer")) {
      pendingSp += el.getBoundingClientRect().height / scale;
      continue;
    }
    if (el.classList.contains("ProseMirror-gapcursor")) continue;
    const n = nodes[i++];
    if (!n) return null;
    const r = el.getBoundingClientRect();
    const cuts = splitsInside(el);
    const cutH = cuts.reduce((a, c) => a + c.h, 0);
    out.positions.push(n.offset);
    out.tops.push((r.top - oy) / scale - pendingSp);
    out.oldSpacer.push(pendingSp);
    out.oldSplit.push(cutH / scale);
    pendingSp = 0;
    const h = (r.height - cutH) / scale;
    if (n.type === "image" && el.classList.contains("wrap")) {
      // Flota: el text del costat ja es mesura amb l'espai que li deixa.
      out.blocks.push({ h: 0, need: h });
      out.anchors.push(null);
    } else if (n.type === "pageBreak") {
      out.blocks.push({ h: 0, brk: true });
      out.anchors.push(null);
    } else if (n.type === "paragraph") {
      const ls = textLines(el);
      out.blocks.push({ h, lines: ls.map((l) => (l.bottom - r.top - shiftAbove(l.top, cuts)) / scale), minLines: 2 });
      out.anchors.push(ls.map((l) => ({ x: l.left, y: (l.top + l.bottom) / 2 })));
    } else if (n.type === "bulletList" || n.type === "orderedList") {
      const lis = [...el.children].filter((c) => c.tagName === "LI") as HTMLElement[];
      const starts: number[] = [];
      n.node.forEach((_c, off) => starts.push(n.offset + 1 + off));
      if (lis.length === starts.length && lis.length >= 2) {
        out.blocks.push({
          h,
          lines: lis.map((li) => {
            const lr = li.getBoundingClientRect();
            return (lr.bottom - r.top - shiftAbove(lr.top, cuts)) / scale;
          }),
          minLines: 1,
        });
        out.anchors.push(starts.map((pos) => ({ pos })));
      } else {
        out.blocks.push({ h });
        out.anchors.push(null);
      }
    } else if (n.type === "toc" || n.type === "bibliography") {
      // Blocs generats: es parteixen entre elements, com una llista (els talls van dins del seu DOM).
      const lis = [...el.querySelectorAll("li")] as HTMLElement[];
      if (lis.length >= 2) {
        out.blocks.push({
          h,
          lines: lis.map((li) => {
            const lr = li.getBoundingClientRect();
            return (lr.bottom - r.top - shiftAbove(lr.top, cuts)) / scale;
          }),
          minLines: 1,
        });
        out.anchors.push(lis.map((_li, k) => ({ inner: k })));
      } else {
        out.blocks.push({ h });
        out.anchors.push(null);
      }
    } else if (n.type === "table") {
      const rows = [...el.querySelectorAll("tr")] as HTMLElement[];
      const starts: number[] = [];
      n.node.forEach((_r, off) => starts.push(n.offset + 1 + off));
      if (rows.length === starts.length && rows.length >= 2) {
        const hasHead = !!rows[0].querySelector("th");
        const headH = rows[0].getBoundingClientRect().height / scale;
        out.blocks.push({
          h,
          lines: rows.map((tr) => (tr.getBoundingClientRect().bottom - r.top) / scale),
          minLines: 1,
          minFirst: hasHead ? 2 : 1,
          repeatHead: hasHead ? headH : 0,
        });
        out.anchors.push(starts.map((pos) => ({ pos, row: true })));
      } else {
        out.blocks.push({ h });
        out.anchors.push(null);
      }
    } else {
      out.blocks.push({ h, keepWithNext: n.type === "heading" });
      out.anchors.push(null);
    }
  }
  return i === nodes.length ? out : null;
}
