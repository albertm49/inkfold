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

type Sel = { id: string | null; set: (id: string | null) => void };

export function FreeLayer({ editor, box, sheets, focusId, onFocused }: { editor: TEditor; box: Box; sheets: number; focusId: string | null; onFocused: () => void }) {
  const boxes = useEditorState({ editor, selector: ({ editor: e }) => freeBoxes(e) });
  const [selId, setSelId] = useState<string | null>(null);
  const sel: Sel = { id: selId, set: setSelId };
  const layer = useRef<HTMLDivElement>(null);
  const images = boxes.filter((b) => b.src).sort((x, y) => (x.z ?? 0) - (y.z ?? 0));
  const notes = boxes.filter((b) => !b.src);
  const selected = images.find((b) => b.id === selId) ?? null;

  useEffect(() => {
    // Una imatge que acaba de passar a lliure des de la barra de la imatge del text.
    const pick = (e: Event) => setSelId((e as CustomEvent<string>).detail);
    window.addEventListener("inkfold:free-select", pick);
    return () => window.removeEventListener("inkfold:free-select", pick);
  }, []);

  useEffect(() => {
    // Clic fora d'una imatge: es deixa de seleccionar. Amb ⌥ (Alt), un clic tria la imatge de sota encara que
    // estigui darrere del text.
    const down = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest?.(".freeimg, .fi-tools")) return;
      if (e.altKey) {
        const hit = [...document.querySelectorAll<HTMLElement>(".free-layer.back .freeimg[data-free-id]")]
          .reverse()
          .find((n) => {
            const r = n.getBoundingClientRect();
            return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
          });
        if (hit) {
          e.preventDefault();
          e.stopPropagation();
          setSelId(hit.dataset.freeId ?? null);
          return;
        }
      }
      setSelId(null);
    };
    const key = (e: KeyboardEvent) => {
      if (!selId) return;
      if (e.key === "Escape") setSelId(null);
      if ((e.key === "Delete" || e.key === "Backspace") && !(e.target as HTMLElement).closest?.("input, textarea, [contenteditable=true]")) {
        e.preventDefault();
        updateFree(editor, selId, null);
        setSelId(null);
        useStore.getState().showToast(t("Imatge esborrada"), t("Desfés"), () => editor.commands.undo());
      }
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key);
    };
  }, [selId, editor]);

  const common = { editor, box, sheets, sel, images };
  return (
    <>
      {/* Darrere del text: per sota del full de text (z-index 0); el marc per moure-la, a la capa de davant. */}
      <div className="free-layer back">
        {images.filter((b) => b.back).map((a) => (
          <FreeImage key={a.id} a={a} {...common} mode="show" />
        ))}
      </div>
      <div className="free-layer" ref={layer}>
        {images.filter((b) => !b.back).map((a) => (
          <FreeImage key={a.id} a={a} {...common} mode="full" />
        ))}
        {selected?.back && <FreeImage key={"f" + selected.id} a={selected} {...common} mode="frame" />}
        {notes.map((a) => (
          <FreeNote key={a.id} a={a} box={box} sheets={sheets} editor={editor} autoFocus={focusId === a.id} onFocused={onFocused} />
        ))}
      </div>
    </>
  );
}

type Drag = { dx: number; dy: number; dw: number; rot: number | null };

/** Imatge lliure, com a Word: es mou arrossegant-la; la cantonada en canvia la mida (sense deformar-la); la nansa
 *  de dalt la gira (amb ⇧, de 15 en 15 graus); i, seleccionada, té una barra per posar-la darrere o davant del text,
 *  canviar-ne l'ordre i la transparència, tornar-la al text o esborrar-la.
 *  `mode`: «full» (es veu i es toca), «show» (només es veu: darrere del text) o «frame» (el marc i les nanses d'una
 *  imatge de darrere del text, a la capa de davant). */
function FreeImage({ a, editor, box, sheets, sel, images, mode }: { a: FreeBoxAttrs; editor: TEditor; box: Box & { contentW?: number }; sheets: number; sel: Sel; images: FreeBoxAttrs[]; mode: "full" | "show" | "frame" }) {
  const [data, setData] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [opOpen, setOpOpen] = useState(false);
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
  const selected = sel.id === a.id;
  const top = (a.page - 1) * (box.H + GAP) + a.y * MM;
  const left = a.x * MM;
  const width = Math.max(4 * MM, a.w * MM + (drag?.dw ?? 0));
  const rot = drag?.rot ?? a.rot ?? 0;

  const start = (e: React.PointerEvent, kind: "move" | "size" | "rot") => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    sel.set(a.id);
    setOpOpen(false);
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const pages = el.closest(".pages") as HTMLElement;
    const z = pages.getBoundingClientRect().width / box.W || 1;
    const wrap = el.closest(".freeimg") as HTMLElement;
    const r = wrap.querySelector(".fi-body")!.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const sx = e.clientX;
    const sy = e.clientY;
    const rad = ((a.rot ?? 0) * Math.PI) / 180;
    let d: Drag = { dx: 0, dy: 0, dw: 0, rot: null };
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / z;
      const dy = (ev.clientY - sy) / z;
      if (kind === "move") d = { dx, dy, dw: 0, rot: null };
      else if (kind === "size") d = { dx: 0, dy: 0, dw: Math.max(4 * MM - a.w * MM, dx * Math.cos(rad) + dy * Math.sin(rad)), rot: null };
      else {
        let deg = (Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180) / Math.PI + 90;
        if (deg > 180) deg -= 360;
        // Amb ⇧, de 15 en 15; si no, s'enganxa a 0, 90, 180… quan hi passa a prop.
        deg = ev.shiftKey ? Math.round(deg / 15) * 15 : Math.abs(deg - Math.round(deg / 90) * 90) < 4 ? Math.round(deg / 90) * 90 : Math.round(deg);
        if (deg <= -180) deg += 360;
        d = { dx: 0, dy: 0, dw: 0, rot: deg };
      }
      setDrag(d);
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      setDrag(null);
      const pageWmm = box.W / MM;
      if (kind === "rot") {
        if (d.rot != null && d.rot !== (a.rot ?? 0)) updateFree(editor, a.id, { rot: d.rot });
        return;
      }
      if (kind === "size") {
        if (d.dw) updateFree(editor, a.id, { w: Math.max(4, Math.round((a.w + d.dw / MM) * 10) / 10) });
        return;
      }
      if (!d.dx && !d.dy) return;
      // Pot canviar de full: queda ancorada al full on la deixes anar. Una imatge pot sobresortir del full (com a Word).
      const absTop = top + d.dy;
      const i = Math.min(sheets - 1, Math.max(0, Math.floor((absTop + 8) / (box.H + GAP))));
      const x = Math.min(Math.max(-a.w + 5, (left + d.dx) / MM), pageWmm - 5);
      const y = Math.min(Math.max(-20, (absTop - i * (box.H + GAP)) / MM), box.H / MM - 6);
      updateFree(editor, a.id, { page: i + 1, x, y });
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const zs = images.map((b) => b.z ?? 0);
  const set = (patch: Partial<FreeBoxAttrs>) => updateFree(editor, a.id, patch);
  const interactive = mode !== "show";
  const tools = selected && interactive && !drag && (
    <div className="fi-tools" role="toolbar" aria-label={t("Imatge lliure")} onPointerDown={(e) => e.stopPropagation()} onMouseDown={(e) => e.preventDefault()}>
      <button type="button" className={a.back ? "on" : ""} title={a.back ? t("Posa-la davant del text") : t("Posa-la darrere del text")} aria-label={a.back ? t("Posa-la davant del text") : t("Posa-la darrere del text")} aria-pressed={!!a.back} onClick={() => set({ back: !a.back })}>
        <Icon name="behind" />
      </button>
      <button type="button" title={t("Porta-la al davant")} aria-label={t("Porta-la al davant")} disabled={(a.z ?? 0) >= Math.max(...zs) && zs.filter((v) => v === (a.z ?? 0)).length === 1} onClick={() => set({ z: Math.max(...zs) + 1 })}>
        <Icon name="front" />
      </button>
      <button type="button" title={t("Envia-la al fons")} aria-label={t("Envia-la al fons")} disabled={(a.z ?? 0) <= Math.min(...zs) && zs.filter((v) => v === (a.z ?? 0)).length === 1} onClick={() => set({ z: Math.min(...zs) - 1 })}>
        <Icon name="back" />
      </button>
      <button type="button" className={opOpen ? "on" : ""} title={t("Transparència")} aria-label={t("Transparència")} aria-expanded={opOpen} onClick={() => setOpOpen(!opOpen)}>
        <Icon name="opacity" />
      </button>
      <button type="button" title={t("Gira 90°")} aria-label={t("Gira 90°")} onClick={() => set({ rot: (((rot + 90 + 180) % 360) + 360) % 360 - 180 })}>
        <Icon name="rotate" />
      </button>
      <span className="fi-sep" />
      <button type="button" title={t("Torna-la al text (on tens el cursor)")} aria-label={t("Torna la imatge al text")} onClick={() => updateFree(editor, a.id, { toText: (box.contentW ?? box.W) / MM })}>
        <Icon name="wrap" />
      </button>
      <button
        type="button"
        className="fb-del"
        title={t("Esborra la imatge")}
        aria-label={t("Esborra la imatge")}
        onClick={() => {
          updateFree(editor, a.id, null);
          sel.set(null);
          useStore.getState().showToast(t("Imatge esborrada"), t("Desfés"), () => editor.commands.undo());
        }}
      >
        <Icon name="x" />
      </button>
      {opOpen && (
        <label className="fi-op">
          <span>{t("Opacitat")}</span>
          <input type="range" min={10} max={100} step={5} value={Math.round((a.op ?? 1) * 100)} onChange={(e) => set({ op: +e.target.value / 100 })} />
          <b>{Math.round((a.op ?? 1) * 100)}%</b>
        </label>
      )}
    </div>
  );
  return (
    <div
      className={`freebox freeimg fi-${mode} ${selected ? "selected" : ""} ${drag ? "dragging" : ""}`}
      style={{ top, left, width, zIndex: mode === "frame" ? 50 : undefined, transform: drag && (drag.dx || drag.dy) ? `translate(${drag.dx}px, ${drag.dy}px)` : undefined }}
      data-free-id={mode === "frame" ? undefined : a.id}
      onPointerDown={interactive ? (e) => start(e, "move") : undefined}
      onClick={mode === "show" ? () => sel.set(a.id) : undefined}
    >
      {tools}
      <div className="fi-body" style={{ transform: rot ? `rotate(${rot}deg)` : undefined, opacity: mode === "frame" ? undefined : (a.op ?? 1) }}>
        {missing ? <div className="freeimg-missing">{t("No es troba la imatge: {src}", { src: a.src ?? "" })}</div> : <img src={data ?? undefined} alt={a.alt || ""} draggable={false} />}
        {interactive && (
          <>
            <span className="fi-rot" title={t("Arrossega per girar-la (amb ⇧, de 15 en 15 graus)")} onPointerDown={(e) => start(e, "rot")} />
            <span className="fi-size" title={t("Arrossega per canviar la mida")} onPointerDown={(e) => start(e, "size")} />
          </>
        )}
      </div>
      {drag?.rot != null && <span className="fi-deg">{drag.rot}°</span>}
    </div>
  );
}
