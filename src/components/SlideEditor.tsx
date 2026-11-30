// Editor de presentacions: miniatures a l'esquerra, la diapositiva al centre (editable),
// les notes de l'orador a sota i el panell de Disseny a la dreta. Es desa com a Markdown (lib/slides.ts).
import { EditorContent, useEditor, useEditorState, type Editor as TEditor } from "@tiptap/react";
import { Placeholder } from "@tiptap/extensions";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { api } from "../lib/api";
import { folderOf, nowIso, parseDoc, serializeDoc, titleFromPath, type Front } from "../lib/doc";
import { TRANSITIONS, slideMarkdown, restoreStructure, blankSlide, LAYOUTS, layoutOf, newId, parseSlides, readCfg, slideSize, slidesMarkdown, THEMES, type Box, type DeckCfg, type LayoutId, type Slide } from "../lib/slides";
import { slideExtensions } from "../editor/slideKit";
import { primeAsset, setAssetResolver, mdSrc } from "../editor/media";
import { useStore } from "../store";
import { Icon } from "./Icon";
import { fitRegion, regionStyle, slideVars, SlideView } from "./SlideView";
import { Presenter } from "./Presenter";
import { tabKeys } from "./Inspector";
import { SlideAiTab } from "./SlideAiTab";
import { localStamp, VersionsTab } from "./VersionsPanel";
import { t } from "../i18n";

type SaveState = "saved" | "dirty" | "saving" | "error";
type Field = "title" | "body" | "body2";

/* ---------- Quadre de text editable ---------- */

function RegionEditor({ md, onChange, placeholder, single, className, style, onFocus, autoFit = true }: { md: string; onChange: (md: string) => void; placeholder: string; single?: boolean; className: string; style?: CSSProperties; onFocus: (e: TEditor) => void; autoFit?: boolean }) {
  const cb = useRef(onChange);
  cb.current = onChange;
  // L'últim Markdown que ha sortit d'aquí: si el de fora és diferent (una imatge inserida, desfer), es recarrega.
  const last = useRef(md);
  const wrap = useRef<HTMLDivElement>(null);
  const fit = () => autoFit && wrap.current && fitRegion(wrap.current);
  const editor = useEditor({
    extensions: [...slideExtensions(), Placeholder.configure({ placeholder })],
    editorProps: {
      attributes: { spellcheck: "true", lang: "ca", "aria-label": placeholder },
      handleKeyDown: (_v, e) => {
        // El títol és d'una sola línia.
        if (single && e.key === "Enter") return true;
        return false;
      },
    },
    onCreate: ({ editor: e }) => {
      e.commands.setContent(md, { emitUpdate: false, contentType: "markdown" });
      requestAnimationFrame(fit);
    },
    onUpdate: ({ editor: e }) => {
      let out = e.getMarkdown();
      if (single) out = out.replace(/^#+\s*/, "").replace(/\s*\n+\s*/g, " ");
      last.current = out.trim();
      cb.current(last.current);
      fit();
    },
    onFocus: ({ editor: e }) => onFocus(e),
  });
  useEffect(() => {
    if (!editor || md === last.current) return;
    last.current = md;
    editor.commands.setContent(md, { emitUpdate: false, contentType: "markdown" });
    fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [md, editor]);
  useLayoutEffect(() => {
    fit();
  });
  return (
    <div ref={wrap} className={className} style={style}>
      <EditorContent editor={editor} className="sr-ed" />
    </div>
  );
}

/* ---------- Caixa lliure (es mou i es canvia de mida) ---------- */

function FreeBoxEdit({ box, scale, W, H, selected, onSelect, onStart, onChange, onDelete, onFocus }: { box: Box; scale: number; W: number; H: number; selected: boolean; onSelect: () => void; onStart: () => void; onChange: (b: Partial<Box>) => void; onDelete: () => void; onFocus: (e: TEditor) => void }) {
  const drag = (e: React.PointerEvent, kind: "move" | "size") => {
    e.preventDefault();
    e.stopPropagation();
    onSelect();
    onStart();
    const sx = e.clientX;
    const sy = e.clientY;
    const start = { ...box };
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const dx = ((ev.clientX - sx) / (W * scale)) * 100;
      const dy = ((ev.clientY - sy) / (H * scale)) * 100;
      if (kind === "move") onChange({ x: Math.round((start.x + dx) * 10) / 10, y: Math.round((start.y + dy) * 10) / 10 });
      else onChange({ w: Math.max(4, Math.round((start.w + dx) * 10) / 10), h: Math.max(4, Math.round((start.h + dy) * 10) / 10) });
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  return (
    <div className={`sbox ${selected ? "on" : ""}`} style={{ left: `${box.x}%`, top: `${box.y}%`, width: `${box.w}%`, height: `${box.h}%` }} onPointerDown={onSelect}>
      <RegionEditor md={box.md} single={false} placeholder={t("Text de la caixa")} className="sr sbox-v" style={{ inset: 0, width: "100%", height: "100%", "--size": "24px" } as CSSProperties} onChange={(md) => onChange({ md })} onFocus={onFocus} />
      <span className="sbox-grip" title={t("Arrossega per moure la caixa")} onPointerDown={(e) => drag(e, "move")}>
        <Icon name="grip" />
      </span>
      <span className="sbox-size" title={t("Arrossega per canviar la mida")} onPointerDown={(e) => drag(e, "size")} />
      {selected && (
        <button className="sbox-del" title={t("Esborra la caixa")} aria-label={t("Esborra la caixa")} onPointerDown={(e) => e.stopPropagation()} onClick={onDelete}>
          <Icon name="x" />
        </button>
      )}
    </div>
  );
}

/* ---------- Barra de format del quadre actiu ---------- */

const SIZES = [0.6, 0.8, 1, 1.25, 1.6, 2.2];
const SLIDE_COLORS = ["#2C2721", "#FFFFFF", "#47705F", "#5F7896", "#8A6E93", "#B06C62", "#B5873A", "#A8322D"];

function FormatBar({ editor, accent }: { editor: TEditor | null; accent: string }) {
  const [colors, setColors] = useState(false);
  const st = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      if (!e) return null;
      const $f = e.state.selection.$from;
      const top = $f.depth >= 1 ? $f.node(1) : null;
      return {
        b: e.isActive("bold"),
        i: e.isActive("italic"),
        ul: e.isActive("bulletList"),
        ol: e.isActive("orderedList"),
        size: Number(e.getAttributes("fontSize").size) || 1,
        color: String(e.getAttributes("textColor").color || ""),
        align: (top?.attrs.textAlign as string | null) ?? null,
      };
    },
  });
  const c = () => editor!.chain().focus();
  const dis = !editor || editor.isDestroyed;
  const keep = (e: React.MouseEvent) => e.preventDefault();
  const bump = (d: number) => {
    const i = SIZES.findIndex((x) => x >= (st?.size ?? 1) - 0.001);
    const n = SIZES[Math.max(0, Math.min(SIZES.length - 1, (i < 0 ? 2 : i) + d))];
    if (n === 1) c().unsetFontSize().run();
    else c().setFontSize(n).run();
  };
  return (
    <div className="sfmt" role="toolbar" aria-label={t("Format del text")}>
      <button className={st?.b ? "on" : ""} disabled={dis} title={t("Negreta (⌘B)")} aria-label={t("Negreta")} onMouseDown={keep} onClick={() => c().toggleBold().run()}>
        <b>B</b>
      </button>
      <button className={st?.i ? "on" : ""} disabled={dis} title={t("Cursiva (⌘I)")} aria-label={t("Cursiva")} onMouseDown={keep} onClick={() => c().toggleItalic().run()}>
        <i>I</i>
      </button>
      <button disabled={dis} title={t("Lletra més petita")} aria-label={t("Lletra més petita")} onMouseDown={keep} onClick={() => bump(-1)}>
        <span className="sfmt-a sm">A</span>
      </button>
      <button disabled={dis} title={t("Lletra més gran")} aria-label={t("Lletra més gran")} onMouseDown={keep} onClick={() => bump(1)}>
        <span className="sfmt-a">A</span>
      </button>
      <span className="sfmt-col">
        <button disabled={dis} title={t("Color del text")} aria-label={t("Color del text")} aria-expanded={colors} onMouseDown={keep} onClick={() => setColors(!colors)}>
          <span className="sfmt-a">A</span>
          <i className="sfmt-bar" style={{ background: st?.color || "currentColor" }} />
        </button>
        {colors && !dis && (
          <>
            <div className="menu-catch" onMouseDown={() => setColors(false)} />
            <div className="sfmt-pop" role="menu" aria-label={t("Color del text")}>
              <button className="sw auto" title={t("El del tema")} aria-label={t("Color del tema")} onMouseDown={keep} onClick={() => (c().unsetTextColor().run(), setColors(false))} />
              {[...new Set([accent, ...SLIDE_COLORS])].map((col) => (
                <button key={col} className={`sw ${st?.color.toLowerCase() === col.toLowerCase() ? "on" : ""}`} title={col} aria-label={t("Color {c}", { c: col })} style={{ background: col }} onMouseDown={keep} onClick={() => (c().setTextColor(col).run(), setColors(false))} />
              ))}
            </div>
          </>
        )}
      </span>
      {(
        [
          ["left", "alignLeft", t("Alinea a l'esquerra")],
          ["center", "alignCenter", t("Centra")],
          ["right", "alignRight", t("Alinea a la dreta")],
        ] as const
      ).map(([a, ic, l]) => (
        <button key={a} className={st?.align === a ? "on" : ""} disabled={dis} title={l} aria-label={l} onMouseDown={keep} onClick={() => c().setTextAlign(a).run()}>
          <Icon name={ic} />
        </button>
      ))}
      <button className={st?.ul ? "on" : ""} disabled={dis} title={t("Llista de punts")} aria-label={t("Llista de punts")} onMouseDown={keep} onClick={() => c().toggleBulletList().run()}>
        <Icon name="list" />
      </button>
      <button className={st?.ol ? "on" : ""} disabled={dis} title={t("Llista numerada")} aria-label={t("Llista numerada")} onMouseDown={keep} onClick={() => c().toggleOrderedList().run()}>
        <Icon name="olist" />
      </button>
    </div>
  );
}

/* ---------- Miniatura d'un disseny (panell) ---------- */

function LayoutThumb({ id }: { id: LayoutId }) {
  const L = layoutOf(id);
  const r = (x: { x: number; y: number; w: number; h: number } | undefined, cls: string) =>
    x && <i className={cls} style={{ left: `${x.x}%`, top: `${x.y}%`, width: `${x.w}%`, height: `${x.h}%` }} />;
  return (
    <span className="lthumb" aria-hidden="true">
      {r(L.title, "lt-t")}
      {r(L.body, "lt-b")}
      {r(L.body2, "lt-b")}
    </span>
  );
}

/* ---------- Editor ---------- */

export function SlideEditor() {
  const current = useStore((s) => s.current)!;
  const reloadSeq = useStore((s) => s.reloadSeq);
  const fail = useStore((s) => s.fail);
  const showToast = useStore((s) => s.showToast);
  const inspector = useStore((s) => s.inspector);
  const setInspector = useStore((s) => s.setInspector);
  const panel = inspector != null;

  const [front, setFront] = useState<Front>({});
  const [slides, setSlides] = useState<Slide[]>([]);
  const [sel, setSel] = useState(0);
  const [selBox, setSelBox] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [save, setSave] = useState<SaveState>("saved");
  const [present, setPresent] = useState<number | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [activeEd, setActiveEd] = useState<TEditor | null>(null);
  const [scale, setScale] = useState(0.5);
  const [dragFrom, setDragFrom] = useState<number | null>(null);

  const frontRef = useRef<Front>({});
  const slidesRef = useRef<Slide[]>([]);
  const pathRef = useRef<string | null>(null);
  const lastKey = useRef("");
  const dirty = useRef(false);
  const timer = useRef(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const thumbsRef = useRef<HTMLDivElement>(null);
  const skipLoad = useRef<string | null>(null);

  const cfg: DeckCfg = useMemo(() => readCfg(front.slides), [front.slides]);
  const { W, H } = slideSize(cfg.ratio);
  const slide = slides[Math.min(sel, slides.length - 1)];

  /* ---------- Desar ---------- */
  // Versions automàtiques, com als documents: la presentació tal com era en obrir-la i un cop cada deu minuts.
  const openedSrc = useRef<string | null>(null);
  const lastAuto = useRef(0);
  const [versionSeq, setVersionSeq] = useState(0);
  const autoVersion = (path: string, content: string) =>
    void api
      .saveVersion(path, content, "", localStamp())
      .then((v) => v && setVersionSeq((n) => n + 1))
      .catch(() => {});
  const keyOf = (f: Front, s: Slide[]) => JSON.stringify({ ...f, updated: undefined }) + "\n" + slidesMarkdown(s);
  const doSave = useCallback(async () => {
    const p = pathRef.current;
    if (!p) return;
    window.clearTimeout(timer.current);
    const key = keyOf(frontRef.current, slidesRef.current);
    if (key === lastKey.current) {
      dirty.current = false;
      setSave("saved");
      return;
    }
    setSave("saving");
    try {
      const f = { ...frontRef.current, updated: nowIso() };
      if (openedSrc.current != null) {
        autoVersion(p, openedSrc.current);
        openedSrc.current = null;
        lastAuto.current = Date.now();
      }
      const out = serializeDoc(f, slidesMarkdown(slidesRef.current));
      await api.write(p, out);
      useStore.getState().refreshLinks();
      if (Date.now() - lastAuto.current > 10 * 60 * 1000) {
        autoVersion(p, out);
        lastAuto.current = Date.now();
      }
      lastKey.current = key;
      dirty.current = false;
      setSave("saved");
    } catch (e) {
      setSave("error");
      fail(e);
    }
  }, [fail]);
  const schedule = () => {
    dirty.current = true;
    setSave("dirty");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void doSave(), 600);
  };

  useEffect(() => {
    useStore.setState({
      flush: async () => {
        if (dirty.current) await doSave();
      },
      editorDirty: () => dirty.current,
      editor: null,
    });
  }, [doSave]);
  useEffect(() => {
    const h = () => {
      if (dirty.current) void doSave();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [doSave]);

  const update = (fn: (s: Slide[]) => Slide[]) => {
    const n = fn(slidesRef.current);
    slidesRef.current = n;
    setSlides(n);
    schedule();
  };
  const patchSlide = (i: number, p: Partial<Slide>) => update((s) => s.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const setF = (p: Partial<Front>) => {
    frontRef.current = { ...frontRef.current, ...p };
    setFront(frontRef.current);
    schedule();
  };
  const setCfg = (p: Partial<DeckCfg>) => setF({ slides: { ...readCfg(frontRef.current.slides), ...p } });

  /* ---------- Desfer i refer (canvis d'estructura) ---------- */
  type Snap = { slides: Slide[]; front: Front; sel: number };
  const undoStack = useRef<Snap[]>([]);
  const redoStack = useRef<Snap[]>([]);
  const selRef = useRef(0);
  selRef.current = sel;
  const snapNow = (): Snap => ({ slides: slidesRef.current, front: frontRef.current, sel: selRef.current });
  /** Desa l'estat d'abans d'un canvi d'estructura (afegir, moure, esborrar, dissenys, caixes, tema). */
  const snapshot = () => {
    undoStack.current.push(snapNow());
    if (undoStack.current.length > 100) undoStack.current.shift();
    redoStack.current = [];
  };
  const step = (from: React.MutableRefObject<Snap[]>, to: React.MutableRefObject<Snap[]>) => {
    const snap = from.current.pop();
    if (!snap) return false;
    to.current.push(snapNow());
    const next = restoreStructure(snap.slides, slidesRef.current);
    frontRef.current = { ...frontRef.current, slides: snap.front.slides };
    setFront(frontRef.current);
    update(() => next);
    setSel(Math.min(snap.sel, next.length - 1));
    setSelBox(null);
    return true;
  };
  const undo = () => step(undoStack, redoStack) || showToast(t("No hi ha res més per desfer"));
  const redo = () => step(redoStack, undoStack);

  /* ---------- Càrrega ---------- */
  useEffect(() => {
    if (skipLoad.current === current) {
      skipLoad.current = null;
      pathRef.current = current;
      setAssetResolver(current, (src) => api.readAsset(current, src));
      return;
    }
    let alive = true;
    pathRef.current = null;
    setLoaded(null);
    api
      .read(current)
      .then((src) => {
        if (!alive) return;
        openedSrc.current = src;
        lastAuto.current = Date.now();
        const d = parseDoc(src);
        const f: Front = { ...d.front, title: d.front.title ?? titleFromPath(current) };
        setAssetResolver(current, (s) => api.readAsset(current, s));
        const s = parseSlides(d.body);
        frontRef.current = f;
        slidesRef.current = s;
        setFront(f);
        setSlides(s);
        setSel((i) => Math.min(i, s.length - 1));
        lastKey.current = keyOf(f, s);
        dirty.current = false;
        pathRef.current = current;
        setSave("saved");
        setLoaded(current);
      })
      .catch((e) => alive && fail(e));
    return () => {
      alive = false;
    };
  }, [current, reloadSeq, fail]);

  useEffect(() => {
    setSel(0);
    setSelBox(null);
    undoStack.current = [];
    redoStack.current = [];
  }, [current]);

  // Canvis de fora (un altre programa ha tocat el fitxer).
  useEffect(() => {
    let un: (() => void) | undefined;
    void api
      .onVaultChanged((paths) => {
        const s = useStore.getState();
        void s.refreshTree();
        const p = pathRef.current;
        if (!p || !(paths.includes(p) || paths.includes(""))) return;
        if (dirty.current) {
          s.showToast(t("Aquesta presentació ha canviat fora d'Inkfold"), t("Recarrega"), () => {
            dirty.current = false;
            useStore.setState({ reloadSeq: useStore.getState().reloadSeq + 1 });
          });
        } else useStore.setState({ reloadSeq: s.reloadSeq + 1 });
      })
      .then((u) => (un = u));
    return () => un?.();
  }, []);

  /* ---------- Escala de la diapositiva al centre ---------- */
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const fit = () => {
      const r = el.getBoundingClientRect();
      setScale(Math.max(0.15, Math.min((r.width - 48) / W, (r.height - 32) / H)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [W, H, loaded]);

  /* ---------- Títol del document (= nom del fitxer) ---------- */
  const commitTitle = async () => {
    const p = pathRef.current;
    const t = String(frontRef.current.title || "").trim();
    if (!p || !t || titleFromPath(p) === t) return;
    try {
      await doSave();
      const np = await api.rename(p, t);
      if (np !== p) {
        skipLoad.current = np;
        pathRef.current = np;
        useStore.setState({ current: np });
        await useStore.getState().refreshTree();
      }
    } catch (e) {
      fail(e);
    }
  };

  /* ---------- Diapositives ---------- */
  const addSlide = (layout?: LayoutId) => {
    const cur = slidesRef.current[sel];
    const l = layout ?? (cur && cur.layout !== "title" ? cur.layout : "content");
    const n = blankSlide(l);
    snapshot();
    update((s) => [...s.slice(0, sel + 1), n, ...s.slice(sel + 1)]);
    setSel(sel + 1);
    setSelBox(null);
  };
  const duplicate = (i: number) => {
    const src = slidesRef.current[i];
    const copy: Slide = { ...src, id: newId(), boxes: src.boxes.map((b) => ({ ...b, id: newId() })) };
    snapshot();
    update((s) => [...s.slice(0, i + 1), copy, ...s.slice(i + 1)]);
    setSel(i + 1);
  };
  const remove = (i: number) => {
    const before = slidesRef.current;
    if (before.length <= 1) {
      showToast(t("Una presentació ha de tenir com a mínim una diapositiva"));
      return;
    }
    snapshot();
    update((s) => s.filter((_, j) => j !== i));
    setSel(Math.max(0, Math.min(i, before.length - 2)));
    showToast(t("Diapositiva esborrada (⌘Z per desfer)"), t("Desfés"), () => void undo());
  };
  const moveSlide = (from: number, to: number) => {
    if (from === to) return;
    snapshot();
    update((s) => {
      const a = [...s];
      const [x] = a.splice(from, 1);
      a.splice(to, 0, x);
      return a;
    });
    setSel(to);
  };
  const setField = (i: number, f: Field, md: string) => {
    if (slidesRef.current[i]?.[f] === md) return;
    patchSlide(i, { [f]: md } as Partial<Slide>);
  };
  const patchBox = (i: number, id: string, p: Partial<Box>) => update((s) => s.map((x, j) => (j === i ? { ...x, boxes: x.boxes.map((b) => (b.id === id ? { ...b, ...p } : b)) } : x)));
  const addBox = (md = "") => {
    const b: Box = { id: newId(), x: 30, y: 38, w: 40, h: 22, md };
    snapshot();
    patchSlide(sel, { boxes: [...slide.boxes, b] });
    setSelBox(b.id);
  };
  const insertImage = async () => {
    try {
      const file = await api.pickImage();
      if (!file || !pathRef.current) return;
      const rel = await api.importAsset(pathRef.current, file);
      primeAsset(rel, await api.readAsset(pathRef.current, rel));
      const md = `![](${mdSrc(rel)})`;
      const L = layoutOf(slide.layout);
      snapshot();
      // Al disseny «Imatge gran» (o si el cos és buit) la imatge va al cos; si no, en una caixa lliure.
      if (L.body && (!slide.body.trim() || slide.layout === "image")) setField(sel, "body", (slide.body.trim() ? slide.body.trim() + "\n\n" : "") + md);
      else if (L.body2 && !slide.body2.trim()) setField(sel, "body2", md);
      else addBox(md);
      setActiveEd(null);
    } catch (e) {
      fail(e);
    }
  };

  /** Imatges arrossegades o enganxades: es desen a `adjunts/` i van en una caixa lliure (on s'han deixat anar). */
  const addImageFiles = async (files: File[], at?: { x: number; y: number }) => {
    const p = pathRef.current;
    if (!p) return;
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (!imgs.length) return;
    try {
      const boxes: Box[] = [];
      for (const [k, f] of imgs.entries()) {
        const data = await new Promise<string>((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(String(r.result));
          r.onerror = () => rej(r.error);
          r.readAsDataURL(f);
        });
        const ext = (f.type.split("/")[1] || "png").replace("jpeg", "jpg").replace("svg+xml", "svg");
        const name = f.name && /\.[a-z0-9]+$/i.test(f.name) ? f.name : `captura.${ext}`;
        const rel = await api.saveAsset(p, name, data.slice(data.indexOf(",") + 1));
        primeAsset(rel, data);
        // Mida de la caixa segons la proporció de la imatge (35 % de l'amplada).
        const dim = await new Promise<{ w: number; h: number }>((res) => {
          const im = new Image();
          im.onload = () => res({ w: im.naturalWidth || 4, h: im.naturalHeight || 3 });
          im.onerror = () => res({ w: 4, h: 3 });
          im.src = data;
        });
        const w = 35;
        const h = Math.min(80, (w * (dim.h / dim.w) * W) / H);
        const x = Math.max(0, Math.min(100 - w, (at?.x ?? 50) - w / 2 + k * 3));
        const y = Math.max(0, Math.min(100 - h, (at?.y ?? 50) - h / 2 + k * 3));
        boxes.push({ id: newId(), x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, w, h: Math.round(h * 10) / 10, md: `![](${mdSrc(rel)})` });
      }
      snapshot();
      const i = selRef.current;
      update((s) => s.map((x, j) => (j === i ? { ...x, boxes: [...x.boxes, ...boxes] } : x)));
      setSelBox(boxes[boxes.length - 1].id);
    } catch (e) {
      fail(e);
    }
  };

  /* ---------- Teclat a la llista de miniatures ---------- */
  const onThumbsKey = (e: React.KeyboardEvent) => {
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const to = Math.max(0, Math.min(slides.length - 1, sel + (e.key === "ArrowDown" ? 1 : -1)));
      if (e.altKey) moveSlide(sel, to);
      else setSel(to);
    } else if (e.key === "Backspace" || e.key === "Delete") {
      e.preventDefault();
      remove(sel);
    } else if (mod && e.key.toLowerCase() === "d") {
      e.preventDefault();
      duplicate(sel);
    } else if (e.key === "Enter") {
      e.preventDefault();
      addSlide();
    }
  };
  useEffect(() => {
    thumbsRef.current?.querySelector(".sthumb.on")?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  // ⌘Z / ⌘⇧Z fora dels quadres de text: desfà o refà els canvis d'estructura (dins d'un quadre, el text).
  const undoRef = useRef({ undo, redo });
  undoRef.current = { undo, redo };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      const a = document.activeElement as HTMLElement | null;
      if (a && (a.isContentEditable || a.tagName === "TEXTAREA" || a.tagName === "INPUT")) return;
      if (document.querySelector(".presenter, .palette, [role=dialog]")) return;
      e.preventDefault();
      if (e.shiftKey) undoRef.current.redo();
      else undoRef.current.undo();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // ⌘⏎ presenta des d'aquí; ⌘⇧⏎ des del principi.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && present == null) {
        e.preventDefault();
        setPresent(e.shiftKey ? 0 : sel);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [sel, present]);

  // Ordres de ⌘K: es criden amb esdeveniments i fan servir les funcions d'aquest render.
  const cmdRef = useRef<Record<string, (d?: unknown) => void>>({});
  cmdRef.current = {
    "inkfold:present": (d) => setPresent(d === "start" ? 0 : sel),
    "inkfold:slide-add": () => addSlide(),
    "inkfold:slide-box": () => addBox(),
    "inkfold:slide-image": () => void insertImage(),
    "inkfold:slide-export": (d) => void doExportRef.current?.(d === "pdf" ? "pdf" : "pptx"),
  };
  const doExportRef = useRef<((k: "pptx" | "pdf") => Promise<void>) | null>(null);
  useEffect(() => {
    const names = Object.keys(cmdRef.current);
    const h = (e: Event) => cmdRef.current[e.type]?.((e as CustomEvent).detail);
    names.forEach((n) => window.addEventListener(n, h));
    return () => names.forEach((n) => window.removeEventListener(n, h));
  }, []);

  if (!loaded || !slide) return <main className="main" />;

  const folder = folderOf(current);
  const L = layoutOf(slide.layout);
  const tab = inspector === "ai" || inspector === "versions" ? inspector : "page";
  const TAB_NAME = { page: t("Disseny"), ai: t("IA"), versions: t("Versions") };
  /** Canvis de la IA: s'apliquen de cop i es poden desfer. */
  const applyAi = (next: Slide[], c?: Partial<DeckCfg>, msg?: string) => {
    snapshot();
    if (c) setCfg(c);
    update(() => next);
    setSel((i) => Math.min(i, next.length - 1));
    showToast(msg || t("Fet"), t("Desfés"), () => void undo());
  };
  const theme = THEMES.find((t) => t.id === cfg.theme) || THEMES[0];

  const doExport = async (kind: "pptx" | "pdf") => {
    setExportOpen(false);
    try {
      await doSave();
      const title = String(front.title || titleFromPath(current));
      if (kind === "pptx") {
        const { exportPptx } = await import("../lib/pptx");
        const data = await exportPptx(slidesRef.current, cfg, title);
        const dest = await api.pickSave(t("Exporta a PowerPoint"), `${title.replace(/[\\/:*?"<>|]/g, "-")}.pptx`, "pptx", t("Presentació de PowerPoint"));
        if (!dest) return;
        await api.exportBinary(dest, data);
        showToast(t("Exportat a PowerPoint: {n} diapositives", { n: slidesRef.current.length }));
      } else {
        const { printSlides } = await import("../lib/slidePrint");
        await printSlides(slidesRef.current, cfg);
        showToast(t("PDF preparat: {n} diapositives. Al diàleg, tria «Desa com a PDF».", { n: slidesRef.current.length }));
      }
    } catch (e) {
      fail(e);
    }
  };

  doExportRef.current = doExport;

  return (
    <main id="text" tabIndex={-1} className={`main slides-main ${panel ? "with-ctx" : ""}`}>
      <div className="topbar">
        <div className="crumbs">
          {folder.split("/").filter(Boolean).map((p, i) => (
            <span key={i}>
              {p}{" "}
              <span className="sep" aria-hidden="true">
                /
              </span>
            </span>
          ))}
          <input
            className="deck-title"
            aria-label={t("Títol de la presentació")}
            value={String(front.title ?? "")}
            placeholder={t("Sense títol")}
            onChange={(e) => setF({ title: e.target.value })}
            onBlur={commitTitle}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          />
        </div>
        <span className={`saved ${save === "saving" || save === "dirty" ? "busy" : ""} ${save === "error" ? "error" : ""}`} role="status" aria-live="polite">
          <i />
          {save === "saved" ? t("Desat al disc") : save === "error" ? t("Error en desar") : t("Desant…")}
        </span>
        <button className="tbtn" title={t("Presenta des d'aquesta diapositiva (⌘⏎)")} onClick={() => setPresent(sel)}>
          <Icon name="play" />
          <span className="lbl">{t("Presenta")}</span>
        </button>
        <div className="more-wrap">
          <button className={`tbtn ${exportOpen ? "on" : ""}`} title={t("Exporta a PowerPoint o PDF")} aria-haspopup="menu" aria-expanded={exportOpen} onClick={() => setExportOpen(!exportOpen)}>
            <Icon name="download" />
            <span className="lbl">{t("Exporta")}</span>
          </button>
          {exportOpen && (
            <>
              <div className="menu-catch" onClick={() => setExportOpen(false)} />
              <div className="dropmenu" role="menu" aria-label={t("Exporta")}>
                <button role="menuitem" autoFocus onClick={() => void doExport("pptx")}>
                  <Icon name="slides" />
                  PowerPoint (.pptx)
                </button>
                <button role="menuitem" onClick={() => void doExport("pdf")}>
                  <Icon name="file" />
                  {t("PDF (una diapositiva per full)")}
                </button>
              </div>
            </>
          )}
        </div>
        <button className={`tbtn ico ${panel ? "on" : ""}`} title={t("Panell de disseny (⌘⌥I)")} aria-label={t("Panell de disseny")} aria-pressed={panel} onClick={() => setInspector(panel ? null : "page")}>
          <Icon name="inspector" />
        </button>
      </div>

      <div className="slides-body">
        <div className="sthumbs">
        <div
          className="sthumb-list"
          ref={thumbsRef}
          role="listbox"
          aria-activedescendant={slide ? `sthumb-${slide.id}` : undefined}
          aria-label={t("Diapositives")}
          tabIndex={0}
          onKeyDown={onThumbsKey}
          // Copiar i enganxar diapositives: viatgen com a Markdown, així també van d'una presentació a una altra.
          onCopy={(e) => {
            e.preventDefault();
            e.clipboardData.setData("text/plain", slideMarkdown(slide));
            showToast(t("Diapositiva copiada"));
          }}
          onCut={(e) => {
            e.preventDefault();
            e.clipboardData.setData("text/plain", slideMarkdown(slide));
            remove(sel);
          }}
          onPaste={(e) => {
            const txt = e.clipboardData.getData("text/plain");
            if (!txt.trim()) return;
            e.preventDefault();
            const add = parseSlides(txt).map((x) => ({ ...x, id: newId(), boxes: x.boxes.map((b) => ({ ...b, id: newId() })) }));
            snapshot();
            update((s) => [...s.slice(0, sel + 1), ...add, ...s.slice(sel + 1)]);
            setSel(sel + add.length);
            showToast(add.length === 1 ? t("Diapositiva enganxada") : t("{n} diapositives enganxades", { n: add.length }));
          }}
        >
          {slides.map((s, i) => (
            <div key={s.id} className="sthumb-wrap" role="none">
            <div
              id={`sthumb-${s.id}`}
              role="option"
              aria-selected={i === sel}
              aria-label={s.title ? t("Diapositiva {n}: {title}", { n: i + 1, title: s.title }) : t("Diapositiva {n}", { n: i + 1 })}
              className={`sthumb ${i === sel ? "on" : ""} ${dragFrom != null && dragFrom !== i ? "droppable" : ""}`}
              draggable
              onDragStart={(e) => {
                setDragFrom(i);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", String(i));
              }}
              onDragEnd={() => setDragFrom(null)}
              onDragOver={(e) => dragFrom != null && e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (dragFrom != null) moveSlide(dragFrom, i);
                setDragFrom(null);
              }}
              onClick={() => {
                setSel(i);
                setSelBox(null);
                thumbsRef.current?.focus();
              }}
            >
              <span className="sthumb-n">{i + 1}</span>
              <SlideView slide={s} cfg={cfg} scale={150 / W} />
            </div>
              {/* Fora de l'opció: amb el teclat es fa amb ⌘D i ⌫. */}
              <span className="sthumb-acts" aria-hidden="true">
                <button tabIndex={-1} title={t("Duplica (⌘D)")} aria-label={t("Duplica la diapositiva")} onClick={(e) => (e.stopPropagation(), duplicate(i))}>
                  <Icon name="copy" />
                </button>
                <button tabIndex={-1} title={t("Esborra (⌫)")} aria-label={t("Esborra la diapositiva")} onClick={(e) => (e.stopPropagation(), remove(i))}>
                  <Icon name="trash" />
                </button>
              </span>
            </div>
          ))}
        </div>
          <button className="sthumb-add" title={t("Diapositiva nova (⏎ a la llista)")} onClick={() => addSlide()}>
            <Icon name="plus" /> {t("Diapositiva")}
          </button>
        </div>

        <div className="scenter">
          <div className="stools">
            <button className="tbtn" onClick={() => addSlide()} title={t("Diapositiva nova després d'aquesta")}>
              <Icon name="plus" />
              <span className="lbl">{t("Diapositiva")}</span>
            </button>
            <button className="tbtn" onClick={() => addBox()} title={t("Caixa de text lliure: la pots moure on vulguis")}>
              <Icon name="textbox" />
              <span className="lbl">{t("Caixa de text")}</span>
            </button>
            <button className="tbtn" onClick={() => void insertImage()} title={t("Imatge")}>
              <Icon name="image" />
              <span className="lbl">{t("Imatge")}</span>
            </button>
            <span className="stools-sep" />
            <FormatBar editor={activeEd && !activeEd.isDestroyed ? activeEd : null} accent={theme.accent} />
            <span className="grow" />
            <span className="scount">
              {sel + 1} / {slides.length}
            </span>
          </div>
          <div
            className="sstage"
            ref={stageRef}
            onPointerDown={(e) => e.target === e.currentTarget && setSelBox(null)}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes("Files")) e.preventDefault();
            }}
            onDropCapture={(e) => {
              const files = [...e.dataTransfer.files];
              if (!files.length) return;
              e.preventDefault();
              e.stopPropagation();
              const r = stageRef.current?.querySelector(".slide-scale")?.getBoundingClientRect();
              const at = r ? { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 } : undefined;
              void addImageFiles(files, at);
            }}
            onPasteCapture={(e) => {
              const files = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
              if (!files.length) return;
              e.preventDefault();
              e.stopPropagation();
              void addImageFiles(files);
            }}
          >
            <div className="slide-scale editing" style={{ width: W * scale, height: H * scale }}>
              <div className={`slide l-${slide.layout}`} style={{ ...slideVars(cfg, slide), transform: `scale(${scale})` }} onPointerDown={(e) => e.target === e.currentTarget && setSelBox(null)}>
                {L.title && (
                  <RegionEditor key={slide.id + "t"} md={slide.title} single placeholder={slide.layout === "title" ? t("Títol de la presentació") : t("Títol|diapositiva")} className={`sr sr-title v-${L.title.valign}`} style={regionStyle(L.title)} onChange={(md) => setField(sel, "title", md)} onFocus={(e) => (setActiveEd(e), setSelBox(null))} />
                )}
                {L.body && (
                  <RegionEditor key={slide.id + "b"} md={slide.body} placeholder={slide.layout === "title" ? t("Subtítol") : slide.layout === "image" ? t("Afegeix una imatge (botó Imatge) o text") : t("Text: escriu, o fes una llista amb «- »")} className={`sr sr-body v-${L.body.valign}`} style={regionStyle(L.body)} onChange={(md) => setField(sel, "body", md)} onFocus={(e) => (setActiveEd(e), setSelBox(null))} />
                )}
                {L.body2 && (
                  <RegionEditor key={slide.id + "c"} md={slide.body2} placeholder={t("Segona columna")} className={`sr sr-body v-${L.body2.valign}`} style={regionStyle(L.body2)} onChange={(md) => setField(sel, "body2", md)} onFocus={(e) => (setActiveEd(e), setSelBox(null))} />
                )}
                {slide.boxes.map((b) => (
                  <FreeBoxEdit
                    key={b.id}
                    box={b}
                    scale={scale}
                    W={W}
                    H={H}
                    selected={selBox === b.id}
                    onSelect={() => setSelBox(b.id)}
                    onStart={snapshot}
                    onChange={(p) => patchBox(sel, b.id, p)}
                    onDelete={() => {
                      snapshot();
                      patchSlide(sel, { boxes: slide.boxes.filter((x) => x.id !== b.id) });
                      setSelBox(null);
                    }}
                    onFocus={setActiveEd}
                  />
                ))}
              </div>
            </div>
          </div>
          <div className="snotes">
            <label htmlFor="snotes">{t("Notes de l'orador")}</label>
            <textarea
              id="snotes"
              key={slide.id}
              defaultValue={slide.notes}
              placeholder={t("El que vols dir en aquesta diapositiva (no surt a la presentació)")}
              onChange={(e) => patchSlide(sel, { notes: e.target.value })}
            />
          </div>
        </div>

        {panel && (
          <aside className="ctx" aria-label={t("Panell")}>
            <div className="ctx-tabs">
              <div className="ctx-tablist" role="tablist" aria-label={t("Eines de la presentació")} onKeyDown={tabKeys}>
              {(
                [
                  ["page", "slides", t("Disseny")],
                  ["ai", "sparkle", t("IA")],
                  ["versions", "history", t("Versions")],
                ] as const
              ).map(([t, ic, l]) => (
                <button key={t} role="tab" aria-selected={tab === t} tabIndex={tab === t ? 0 : -1} className={`ctab ${tab === t ? "on" : ""}`} title={l} aria-label={l} onClick={() => setInspector(t)}>
                  <Icon name={ic} />
                  <span className="ctab-l">{l}</span>
                </button>
              ))}
              </div>
              <span className="grow" />
              <button className="hbtn" title={t("Tanca el panell (⌘⌥I)")} aria-label={t("Tanca el panell (⌘⌥I)")} onClick={() => setInspector(null)}>
                <Icon name="x" />
              </button>
            </div>
            <div className="ctx-body" role="tabpanel" aria-label={TAB_NAME[tab]}>
              <h2 className="ctx-h">{TAB_NAME[tab]}</h2>
              {tab === "versions" ? (
                <VersionsTab
                  ctx={{
                    path: loaded,
                    seq: versionSeq,
                    current: () => serializeDoc(frontRef.current, slidesMarkdown(slidesRef.current)),
                    restore: async (content) => {
                      const p = pathRef.current;
                      if (!p) return;
                      try {
                        await doSave();
                        await api.saveVersion(p, serializeDoc(frontRef.current, slidesMarkdown(slidesRef.current)), t("Abans de restaurar"), localStamp());
                        await api.write(p, content);
                        dirty.current = false;
                        useStore.setState({ reloadSeq: useStore.getState().reloadSeq + 1 });
                        showToast(t("Versió restaurada. L'estat d'abans s'ha desat com a «Abans de restaurar»."));
                      } catch (e) {
                        fail(e);
                      }
                    },
                  }}
                />
              ) : tab === "ai" ? (
                <SlideAiTab slides={slides} cfg={cfg} title={String(front.title || titleFromPath(current))} onApply={applyAi} />
              ) : (
              <>
              <h3 className="psec">{t("Disposició d'aquesta diapositiva")}</h3>
              <div className="lgrid">
                {LAYOUTS.map((l) => (
                  <button key={l.id} className={`lopt ${slide.layout === l.id ? "on" : ""}`} aria-pressed={slide.layout === l.id} onClick={() => (snapshot(), patchSlide(sel, { layout: l.id }))}>
                    <LayoutThumb id={l.id} />
                    <span>{l.name}</span>
                  </button>
                ))}
              </div>
              {(slide.layout === "blank" && (slide.title || slide.body)) || (!L.body2 && slide.body2.trim()) ? (
                <p className="hint">{t("Aquest disseny no mostra tot el text de la diapositiva, però no es perd: torna a un disseny amb més zones per veure'l.")}</p>
              ) : null}
              <h3 className="psec">{t("Tema de la presentació")}</h3>
              <div className="tgrid2">
                {THEMES.map((t) => (
                  <button key={t.id} className={`topt ${cfg.theme === t.id ? "on" : ""}`} aria-pressed={cfg.theme === t.id} onClick={() => (snapshot(), setCfg({ theme: t.id }))}>
                    <span className="tsw" style={{ background: t.bg, color: t.fg, fontFamily: `var(--x)` }}>
                      <b style={{ color: t.fg }}>Aa</b>
                      <i style={{ background: t.accent }} />
                    </span>
                    <span>{t.name}</span>
                  </button>
                ))}
              </div>
              <h3 className="psec">{t("Fons d'aquesta diapositiva")}</h3>
              <div className="pgroup">
                <div className="swrow">
                  <button className={`sw ${!slide.bg ? "on" : ""}`} title={t("El del tema")} aria-label={t("Fons del tema")} style={{ background: theme.bg }} onClick={() => (snapshot(), patchSlide(sel, { bg: undefined }))} />
                  {[...new Set([theme.accent, "#2C2721", "#FBF8F2", "#47705F", "#5F7896", "#B06C62"])].filter((c) => c !== theme.bg).map((c) => (
                    <button key={c} className={`sw ${slide.bg === c ? "on" : ""}`} title={c} aria-label={t("Fons {c}", { c })} style={{ background: c }} onClick={() => (snapshot(), patchSlide(sel, { bg: c }))} />
                  ))}
                </div>
              </div>
              <h3 className="psec">{t("Format")}</h3>
              <div className="seg" role="group" aria-label={t("Format de la diapositiva")}>
                {(["16:9", "4:3"] as const).map((r) => (
                  <button key={r} className={cfg.ratio === r ? "on" : ""} aria-pressed={cfg.ratio === r} onClick={() => (snapshot(), setCfg({ ratio: r }))}>
                    {r === "16:9" ? t("Panoràmic 16:9") : t("Clàssic 4:3")}
                  </button>
                ))}
              </div>
              <h3 className="psec">{t("Transició entre diapositives")}</h3>
              <div className="seg" role="group" aria-label={t("Transició entre diapositives")}>
                {TRANSITIONS.map(([t, l]) => (
                  <button key={t} className={cfg.transition === t ? "on" : ""} aria-pressed={cfg.transition === t} onClick={() => (snapshot(), setCfg({ transition: t }))}>
                    {l}
                  </button>
                ))}
              </div>
              <p className="hint">{t("Es veu en presentar i també surt al PowerPoint exportat.")}</p>
              </>
              )}
            </div>
          </aside>
        )}
      </div>
      {present != null && <Presenter doc={current} slides={slides} cfg={cfg} start={present} onClose={(i) => (setPresent(null), setSel(i))} />}
    </main>
  );
}
