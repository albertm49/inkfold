// Què es pot inserir al document. La mateixa llista alimenta el menú «/», el botó «+» del marge
// i la paleta d'ordres, perquè cada bloc nou aparegui a tot arreu alhora.
import type { Editor as TEditor } from "@tiptap/core";
import { useState } from "react";
import { fold } from "../lib/doc";
import { useStore } from "../store";
import { insertFootnote } from "../editor/footnote";
import { Icon } from "./Icon";

export type TableSize = { cols: number; rows: number };
export type InsertItem = {
  id: string;
  label: string;
  hint: string;
  icon: string;
  group: "Text" | "Pàgina";
  keys: string;
  /** S'insereix on hi ha el cursor, dins de la línia (no en una línia nova). */
  inline?: boolean;
  run: (e: TEditor, size?: TableSize) => void;
};

export const DEFAULT_TABLE: TableSize = { cols: 3, rows: 3 };

export const INSERT_ITEMS: InsertItem[] = [
  { id: "p", label: "Text", hint: "Paràgraf normal", icon: "paragraph", group: "Text", keys: "text paragraf", run: (e) => e.chain().focus().setParagraph().run() },
  { id: "h1", label: "Títol gran", hint: "Encapçalament principal", icon: "h1", group: "Text", keys: "titol gran h1", run: (e) => e.chain().focus().toggleHeading({ level: 1 }).run() },
  { id: "h2", label: "Títol", hint: "Secció", icon: "h2", group: "Text", keys: "titol seccio h2", run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run() },
  { id: "h3", label: "Subtítol", hint: "Subsecció", icon: "h3", group: "Text", keys: "subtitol subseccio h3", run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run() },
  { id: "ul", label: "Llista", hint: "Punts", icon: "list", group: "Text", keys: "llista punts ul", run: (e) => e.chain().focus().toggleBulletList().run() },
  { id: "ol", label: "Llista numerada", hint: "Passos ordenats", icon: "olist", group: "Text", keys: "llista numerada passos ol", run: (e) => e.chain().focus().toggleOrderedList().run() },
  { id: "quote", label: "Cita", hint: "Text destacat", icon: "quote", group: "Text", keys: "cita quote", run: (e) => e.chain().focus().toggleBlockquote().run() },
  { id: "fn", label: "Nota al peu", hint: "Al peu del full, numerada sola · ⌘⌥F", icon: "footnote", group: "Text", keys: "nota peu footnote referencia", inline: true, run: (e) => void insertFootnote(e) },
  { id: "cite", label: "Citació", hint: "Cita una font; surt a la bibliografia", icon: "cite", group: "Text", keys: "citacio referencia font autor apa cita bibliografica", inline: true, run: () => useStore.getState().insertMedia?.("cite") },
  { id: "link", label: "Enllaç a un document", hint: "Escriu [[ i tria'n un de la biblioteca", icon: "link", group: "Text", keys: "enllac document wiki link backlink", inline: true, run: (e) => e.chain().focus().insertContent("[[").run() },
  { id: "code", label: "Bloc de codi", hint: "Monoespaiat", icon: "code", group: "Text", keys: "codi code", run: (e) => e.chain().focus().toggleCodeBlock().run() },
  {
    id: "taula",
    label: "Taula",
    hint: "Escriu «/taula 3 4» per a 3 columnes i 4 files",
    icon: "table",
    group: "Pàgina",
    keys: "taula table",
    run: (e, size = DEFAULT_TABLE) => e.chain().focus().insertTable({ cols: size.cols, rows: size.rows, withHeaderRow: true }).run(),
  },
  { id: "img", label: "Imatge", hint: "Des d'un fitxer; també pots enganxar-la o arrossegar-la", icon: "image", group: "Pàgina", keys: "imatge foto image figura", run: () => useStore.getState().insertMedia?.("image") },
  { id: "sig", label: "Signatura", hint: "Dibuixada, d'una imatge o desada", icon: "signature", group: "Pàgina", keys: "signatura firma signar", run: () => useStore.getState().insertMedia?.("signature") },
  {
    id: "toc",
    label: "Índex",
    hint: "Llista dels títols amb la pàgina de cadascun; s'actualitza sol",
    icon: "toc",
    group: "Pàgina",
    keys: "index sumari continguts toc",
    run: (e) => e.chain().focus().insertContent([{ type: "toc" }, { type: "paragraph" }]).run(),
  },
  {
    id: "bib",
    label: "Bibliografia",
    hint: "Les fonts citades, ordenades i amb format",
    icon: "bib",
    group: "Pàgina",
    keys: "bibliografia referencies fonts",
    run: (e) => e.chain().focus().insertContent([{ type: "bibliography" }, { type: "paragraph" }]).run(),
  },
  { id: "cols", label: "Columnes", hint: "Dues columnes de text, una al costat de l'altra", icon: "columns", group: "Pàgina", keys: "columnes dues costat columns", run: (e) => e.chain().focus().insertColumns(2).run() },
  { id: "hr", label: "Separador", hint: "Línia de pausa", icon: "hr", group: "Pàgina", keys: "separador linia hr", run: (e) => e.chain().focus().setHorizontalRule().run() },
  { id: "salt", label: "Salt de pàgina", hint: "Comença un full nou · ⌘↵", icon: "pagebreak", group: "Pàgina", keys: "salt pagina full", run: (e) => e.chain().focus().setPageBreak().run() },
];

export const itemById = (id: string) => INSERT_ITEMS.find((i) => i.id === id)!;

/** Tipus del bloc on hi ha el cursor, amb els mateixos identificadors que `INSERT_ITEMS`. */
export function activeBlock(e: TEditor): string {
  if (e.isActive("table")) return "taula";
  for (const l of [1, 2, 3] as const) if (e.isActive("heading", { level: l })) return `h${l}`;
  if (e.isActive("blockquote")) return "quote";
  if (e.isActive("bulletList")) return "ul";
  if (e.isActive("orderedList")) return "ol";
  if (e.isActive("codeBlock")) return "code";
  return "p";
}

/** Llegeix el text que segueix «/»: la paraula i, si n'hi ha, la mida de la taula («taula 3 4», «taula 3x4»). */
export function parseSlash(text: string): { query: string; size: TableSize | null } | null {
  const m = /^\/([\p{L}\d]{0,20})((?:[ \t]+\d{1,2}(?:[ \t]*[x×*][ \t]*|[ \t]+)?\d{0,2})?)[ \t]*$/u.exec(text);
  if (!m) return null;
  const nums = (m[2].match(/\d+/g) || []).map(Number);
  if (!nums.length) return { query: m[1], size: null };
  const clamp = (n: number, hi: number) => Math.max(1, Math.min(hi, n));
  return { query: m[1], size: { cols: clamp(nums[0], 20), rows: clamp(nums[1] ?? 3, 60) } };
}

export function filterItems(query: string, size: TableSize | null) {
  const q = fold(query, true, false);
  const list = INSERT_ITEMS.filter((b) => !q || fold(`${b.label} ${b.keys}`, true, false).split(/\s+/).some((w) => w.startsWith(q)) || fold(b.label, true, false).includes(q));
  // Amb una mida escrita, només té sentit la taula.
  return size ? list.filter((b) => b.id === "taula") : list;
}

export const sizeLabel = (s: TableSize) => `${s.cols} ${s.cols === 1 ? "columna" : "columnes"} × ${s.rows} ${s.rows === 1 ? "fila" : "files"}`;

/** Graella per triar la mida de la taula passant-hi el ratolí (com al Word).
 *  Amb el teclat és una sola parada: les fletxes canvien la mida i Enter la insereix. */
export function TablePicker({ onPick, max = { cols: 8, rows: 8 } }: { onPick: (s: TableSize) => void; max?: TableSize }) {
  const [hover, setHover] = useState<TableSize>(DEFAULT_TABLE);
  const move = (dc: number, dr: number) =>
    setHover((h) => ({ cols: Math.max(1, Math.min(max.cols, h.cols + dc)), rows: Math.max(1, Math.min(max.rows, h.rows + dr)) }));
  return (
    <div className="tpick">
      <div
        className="tpick-grid"
        role="button"
        tabIndex={0}
        aria-label={`Taula de ${sizeLabel(hover)}`}
        aria-describedby="tpick-help"
        style={{ gridTemplateColumns: `repeat(${max.cols}, 18px)` }}
        onMouseLeave={() => setHover(DEFAULT_TABLE)}
        onKeyDown={(e) => {
          const k: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
          if (k[e.key]) {
            e.preventDefault();
            move(...k[e.key]);
          } else if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onPick(hover);
          }
        }}
      >
        {Array.from({ length: max.rows * max.cols }, (_, i) => {
          const c = (i % max.cols) + 1;
          const r = Math.floor(i / max.cols) + 1;
          const on = c <= hover.cols && r <= hover.rows;
          return (
            <span
              key={i}
              className={`tcell ${on ? "on" : ""} ${r === 1 ? "head" : ""}`}
              onMouseEnter={() => setHover({ cols: c, rows: r })}
              onClick={() => onPick({ cols: c, rows: r })}
            />
          );
        })}
      </div>
      <span className="tpick-label" aria-live="polite">
        {sizeLabel(hover)}
      </span>
      <span id="tpick-help" hidden>
        Fes servir les fletxes per canviar la mida i Enter per inserir-la.
      </span>
    </div>
  );
}

/** Menú visual del botó «+»: blocs de text, la graella de la taula i els elements de pàgina. */
export function InsertPanel({ onInsert }: { onInsert: (item: InsertItem, size?: TableSize) => void }) {
  const table = INSERT_ITEMS.find((i) => i.id === "taula")!;
  const tile = (it: InsertItem) => (
    <button key={it.id} type="button" className="itile" onClick={() => onInsert(it)} title={it.hint}>
      <Icon name={it.icon} />
      <span>{it.label}</span>
    </button>
  );
  return (
    <div className="ipanel" role="dialog" aria-label="Insereix un bloc">
      <div className="ip-sec">Text</div>
      <div className="ip-grid">{INSERT_ITEMS.filter((i) => i.group === "Text").map(tile)}</div>
      <div className="ip-sec">Taula</div>
      <TablePicker onPick={(s) => onInsert(table, s)} />
      <div className="ip-sec">Pàgina</div>
      <div className="ip-grid">{INSERT_ITEMS.filter((i) => i.group === "Pàgina" && i.id !== "taula").map(tile)}</div>
      <p className="ip-tip">
        També pots escriure <kbd className="kbd">/</kbd> a qualsevol línia buida.
      </p>
    </div>
  );
}
