// Capa lliure de la vista de pàgina: notes escrites on vulguis del full, ancorades al full.
// Les notes són nodes `freeBox` del document (es desen i es desfan com la resta del text),
// però es dibuixen aquí, a sobre dels fulls, en lloc de dins del flux.
import type { Editor as TEditor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { newFreeId, type FreeBoxAttrs } from "../editor/freebox";
import { resolveAsset } from "../editor/media";
import { GAP, MM } from "../lib/page";
import { useStore } from "../store";
import { Icon } from "./Icon";
import { t } from "../i18n";

type Box = { W: number; H: number };

export function freeBoxes(e: TEditor): FreeBoxAttrs[] {
  const out: FreeBoxAttrs[] = [];
  e.state.doc.forEach((n) => {
    if (n.type.name === "freeBox") out.push(n.attrs as FreeBoxAttrs);
  });
  return out;
}

export function updateFree(e: TEditor, id: string, patch: Partial<FreeBoxAttrs> | { toText: number } | null) {
  let at = -1;
  let attrs: FreeBoxAttrs | null = null;
  e.state.doc.forEach((n, pos) => {
    if (n.type.name === "freeBox" && n.attrs.id === id) {
      at = pos;
      attrs = n.attrs as FreeBoxAttrs;
    }
  });
  if (at < 0 || !attrs) return;
  const tr = e.state.tr;
  if (patch && "toText" in patch) {
    // Imatge lliure que torna al text: on hi ha el cursor (o al final), com una imatge normal.
    const a = attrs as FreeBoxAttrs;
    tr.delete(at, at + 1);
    const img = e.schema.nodes.image.create({ src: a.src, alt: a.alt || "", width: Math.round(Math.min(100, Math.max(5, (a.w / ((patch as { toText: number }).toText || 160)) * 100))) });
    const $p = tr.doc.resolve(Math.min(tr.mapping.map(e.state.selection.from), tr.doc.content.size));
    const after = $p.depth >= 1 ? $p.after(1) : tr.doc.content.size;
    tr.insert(after, img);
    e.view.dispatch(tr);
    return;
  }
  if (patch === null) tr.delete(at, at + 1);
  else tr.setNodeMarkup(at, undefined, { ...(attrs as FreeBoxAttrs), ...(patch as Partial<FreeBoxAttrs>) });
  e.view.dispatch(tr);
}

const MIN_W = 8;
const DEFAULT_W = 60;
const EDGE = 4;

/** Manté la nota dins del full: si no hi cap, l'estreny; si sobresurt, la recula. */
export function fitInPage(x: number, w: number, pageWmm: number) {
  const ww = Math.max(MIN_W, Math.min(w, pageWmm - 2 * EDGE));
  const xx = Math.min(Math.max(EDGE, x), pageWmm - EDGE - ww);
  return { x: xx, w: ww };
}

/** Crea una nota al full `page` (1, 2…), a la posició donada en mm. Torna l'id. */
export function addFree(e: TEditor, page: number, x: number, y: number, pageWmm: number): string {
  const id = newFreeId();
  const end = e.state.doc.content.size;
  // Si es crea a prop del marge dret, es fa més estreta abans que reculi, perquè el cursor quedi on has clicat.
  const room = pageWmm - EDGE - x;
  const fit = fitInPage(x, room >= 30 ? Math.min(DEFAULT_W, room) : DEFAULT_W, pageWmm);
  e.view.dispatch(e.state.tr.insert(end, e.schema.nodes.freeBox.create({ id, page, x: fit.x, y, w: fit.w, text: "" })));
  return id;
}

/** On ha caigut un punt de la pantalla: full (1, 2…) i posició en mm, o null si és entre fulls. */
export function pointToPage(clientX: number, clientY: number, pagesEl: HTMLElement, box: Box, sheets: number) {
  const r = pagesEl.getBoundingClientRect();
  const z = r.width / box.W || 1;
  const px = (clientX - r.left) / z;
  const py = (clientY - r.top) / z;
  const i = Math.floor(py / (box.H + GAP));
  const yIn = py - i * (box.H + GAP);
  if (i < 0 || i >= sheets || yIn > box.H || px < 0 || px > box.W) return null;
  return { page: i + 1, x: px / MM, y: yIn / MM };
}

function FreeNote({ a, box, sheets, editor, autoFocus, onFocused }: { a: FreeBoxAttrs; box: Box; sheets: number; editor: TEditor; autoFocus: boolean; onFocused: () => void }) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const [drag, setDrag] = useState<{ dx: number; dy: number; dw: number } | null>(null);
  const [text, setText] = useState(a.text);
  const editing = useRef(false);

  useEffect(() => {
    if (!editing.current) setText(a.text);
  }, [a.text]);

  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text, a.w, drag?.dw]);

  useEffect(() => {
    if (autoFocus) {
      ta.current?.focus();
      onFocused();
    }
  }, [autoFocus, onFocused]);

  const top = (a.page - 1) * (box.H + GAP) + a.y * MM;
  const left = a.x * MM;
  const width = Math.max(8 * MM, a.w * MM + (drag?.dw ?? 0));

  /** Arrossega (mou o canvia l'amplada) amb el punter; desa en deixar anar. */
  const startDrag = (e: React.PointerEvent, mode: "move" | "size") => {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const pages = el.closest(".pages") as HTMLElement;
    const z = pages.getBoundingClientRect().width / box.W || 1;
    const sx = e.clientX;
    const sy = e.clientY;
    let d = { dx: 0, dy: 0, dw: 0 };
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / z;
      const dy = (ev.clientY - sy) / z;
      d = mode === "move" ? { dx, dy, dw: 0 } : { dx: 0, dy: 0, dw: dx };
      setDrag(d);
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      setDrag(null);
      const pageWmm = box.W / MM;
      if (mode === "size") {
        if (d.dw) updateFree(editor, a.id, { w: fitInPage(a.x, a.w + d.dw / MM, pageWmm).w });
        return;
      }
      if (!d.dx && !d.dy) return;
      // Pot canviar de full: la nota queda ancorada al full on la deixes anar.
      const absTop = top + d.dy;
      const i = Math.min(sheets - 1, Math.max(0, Math.floor((absTop + 8) / (box.H + GAP))));
      const fit = fitInPage((left + d.dx) / MM, a.w, pageWmm);
      const y = Math.min(Math.max(0, (absTop - i * (box.H + GAP)) / MM), box.H / MM - 6);
      updateFree(editor, a.id, { page: i + 1, x: fit.x, y });
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  if (a.src) return <FreeImage a={a} top={top} left={left} width={width} drag={drag} startDrag={startDrag} editor={editor} box={box} />;

  return (
    <div
      className={`freebox ${drag ? "dragging" : ""}`}
      style={{ top, left, width, transform: drag ? `translate(${drag.dx}px, ${drag.dy}px)` : undefined }}
      data-free-id={a.id}
    >
      <div className="fb-bar">
        <button type="button" className="fb-grip" title={t("Arrossega per moure la nota")} aria-label={t("Mou la nota")} onPointerDown={(e) => startDrag(e, "move")}>
          <Icon name="grip" />
        </button>
        <button type="button" className="fb-del" title={t("Esborra la nota")} aria-label={t("Esborra la nota")} onMouseDown={(e) => e.preventDefault()} onClick={() => {
            updateFree(editor, a.id, null);
            useStore.getState().showToast(t("Nota lliure esborrada"), t("Desfés"), () => editor.commands.undo());
          }}>
          <Icon name="x" />
        </button>
      </div>
      <textarea
        ref={ta}
        rows={1}
        value={text}
        spellCheck
        lang="ca"
        placeholder={t("Escriu aquí")}
        aria-label={t("Nota lliure del full {n}", { n: a.page })}
        onFocus={() => (editing.current = true)}
        onChange={(e) => {
          setText(e.target.value);
          updateFree(editor, a.id, { text: e.target.value });
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") (e.target as HTMLTextAreaElement).blur();
        }}
        onBlur={() => {
          editing.current = false;
          // Una nota que es deixa buida no es desa.
          if (!text.trim()) updateFree(editor, a.id, null);
        }}
      />
      <span className="fb-size" title={t("Arrossega per canviar l'amplada")} onPointerDown={(e) => startDrag(e, "size")} />
    </div>
  );
}

export function FreeLayer({ editor, box, sheets, focusId, onFocused }: { editor: TEditor; box: Box; sheets: number; focusId: string | null; onFocused: () => void }) {
  const boxes = useEditorState({ editor, selector: ({ editor: e }) => freeBoxes(e) });
  return (
    <div className="free-layer">
      {boxes.map((a) => (
        <FreeNote key={a.id} a={a} box={box} sheets={sheets} editor={editor} autoFocus={focusId === a.id} onFocused={onFocused} />
      ))}
    </div>
  );
}

/** Imatge lliure: es mou arrossegant-la, la nansa en canvia la mida i pot tornar al text. */
function FreeImage({
  a,
  top,
  left,
  width,
  drag,
  startDrag,
  editor,
  box,
}: {
  a: FreeBoxAttrs;
  top: number;
  left: number;
  width: number;
  drag: { dx: number; dy: number; dw: number } | null;
  startDrag: (e: React.PointerEvent, mode: "move" | "size") => void;
  editor: TEditor;
  box: Box & { contentW?: number };
}) {
  const [data, setData] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let alive = true;
    setMissing(false);
    resolveAsset(a.src || "")
      .then((d) => alive && setData(d))
      .catch(() => alive && setMissing(true));
    return () => {
      alive = false;
    };
  }, [a.src]);
  return (
    <div
      className={`freebox freeimg ${drag ? "dragging" : ""}`}
      style={{ top, left, width, transform: drag ? `translate(${drag.dx}px, ${drag.dy}px)` : undefined }}
      data-free-id={a.id}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("button, .fb-size")) return;
        startDrag(e, "move");
      }}
    >
      <div className="fb-bar">
        <button type="button" className="fb-grip" title={t("Arrossega per moure la imatge")} aria-label={t("Mou la imatge")} onPointerDown={(e) => startDrag(e, "move")}>
          <Icon name="grip" />
        </button>
        <button
          type="button"
          className="fb-back"
          title={t("Torna-la al text (on tens el cursor)")}
          aria-label={t("Torna la imatge al text")}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => updateFree(editor, a.id, { toText: (box.contentW ?? box.W) / MM })}
        >
          <Icon name="wrap" />
        </button>
        <button
          type="button"
          className="fb-del"
          title={t("Esborra la imatge")}
          aria-label={t("Esborra la imatge")}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            updateFree(editor, a.id, null);
            useStore.getState().showToast(t("Imatge esborrada"), t("Desfés"), () => editor.commands.undo());
          }}
        >
          <Icon name="x" />
        </button>
      </div>
      {missing ? <div className="freeimg-missing">{t("No es troba la imatge: {src}", { src: a.src ?? "" })}</div> : <img src={data ?? undefined} alt={a.alt || ""} draggable={false} />}
      <span className="fb-size" title={t("Arrossega per canviar la mida")} onPointerDown={(e) => startDrag(e, "size")} />
    </div>
  );
}
