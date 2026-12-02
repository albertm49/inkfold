// Lector de PDF: llegeix un PDF de la biblioteca, deixa seleccionar-ne el text i subratllar-lo.
// Els subratllats es desen en un document de notes normal al costat del PDF («Notes de X.md»): al frontmatter, la
// posició de cada subratllat (per tornar-los a pintar) i, al cos, cada cita amb la pàgina, que pots editar com vulguis.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import "pdfjs-dist/web/pdf_viewer.css";
import { api, errMsg } from "../lib/api";
import { folderOf, newDocContent, parseDoc, serializeDoc } from "../lib/doc";
import { useStore } from "../store";
import { Icon } from "./Icon";
import { t } from "../i18n";

type Rect = [number, number, number, number];
export type Highlight = { id: string; page: number; rects: Rect[]; text: string; color: string };

export const HL_COLORS = ["#ffe58a", "#b9e6c3", "#bcd7f5", "#f6c2cf"];

const b64ToBytes = (b64: string) => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

export const notesPathFor = (pdf: string) => {
  const dir = folderOf(pdf);
  const name = (pdf.split("/").pop() || "PDF").replace(/\.pdf$/i, "");
  return (dir ? dir + "/" : "") + t("Notes de {name}", { name }) + ".md";
};

/** Llegeix els subratllats del frontmatter, tolerant valors escrits a mà. */
export function readHighlights(raw: unknown): Highlight[] {
  if (!Array.isArray(raw)) return [];
  const out: Highlight[] = [];
  for (const h of raw) {
    if (!h || typeof h !== "object") continue;
    const o = h as Record<string, unknown>;
    const rects = Array.isArray(o.rects) ? o.rects.filter((r): r is Rect => Array.isArray(r) && r.length === 4 && r.every((n) => typeof n === "number" && Number.isFinite(n))) : [];
    const page = Number(o.page);
    if (!rects.length || !Number.isInteger(page) || page < 1) continue;
    out.push({ id: String(o.id ?? Math.random().toString(36).slice(2, 9)), page, rects, text: String(o.text ?? ""), color: HL_COLORS.includes(String(o.color)) ? String(o.color) : HL_COLORS[0] });
  }
  return out;
}

/** Ajunta els rectangles de la selecció que són a la mateixa línia (el navegador en dona un per tros de text). */
export function mergeRects(rs: Rect[]): Rect[] {
  const sorted = [...rs].filter((r) => r[2] > 0.001 && r[3] > 0.001).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const out: Rect[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && Math.abs(last[1] - r[1]) < r[3] * 0.5 && r[0] <= last[0] + last[2] + 0.01) {
      const x2 = Math.max(last[0] + last[2], r[0] + r[2]);
      const y1 = Math.min(last[1], r[1]);
      const y2 = Math.max(last[1] + last[3], r[1] + r[3]);
      out[out.length - 1] = [last[0], y1, x2 - last[0], y2 - y1];
    } else out.push([...r] as Rect);
  }
  return out.map((r) => r.map((n) => Math.round(n * 10000) / 10000) as Rect);
}

type PageSize = { w: number; h: number };

function PdfPage({ doc, n, size, width, highlights, onRemove }: { doc: PDFDocumentProxy; n: number; size: PageSize; width: number; highlights: Highlight[]; onRemove: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const height = (width * size.h) / size.w;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), { rootMargin: "800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let task: RenderTask | null = null;
    let cancelled = false;
    let layer: { cancel: () => void } | null = null;
    void (async () => {
      const { TextLayer } = await import("pdfjs-dist");
      const page = await doc.getPage(n);
      if (cancelled) return;
      const scale = width / page.getViewport({ scale: 1 }).width;
      const vp = page.getViewport({ scale });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const c = canvas.current!;
      c.width = Math.floor(vp.width * dpr);
      c.height = Math.floor(vp.height * dpr);
      c.style.width = `${vp.width}px`;
      c.style.height = `${vp.height}px`;
      task = page.render({ canvas: c, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      await task.promise.catch(() => undefined);
      if (cancelled || !text.current) return;
      text.current.replaceChildren();
      text.current.style.setProperty("--scale-factor", String(scale));
      const tl = new TextLayer({ textContentSource: page.streamTextContent(), container: text.current, viewport: vp });
      layer = tl;
      await tl.render().catch(() => undefined);
    })();
    return () => {
      cancelled = true;
      task?.cancel();
      layer?.cancel();
    };
  }, [visible, doc, n, width]);

  return (
    <div className="pdf-page" ref={box} data-page={n} style={{ width, height }}>
      <canvas ref={canvas} />
      <div className="pdf-hls" aria-hidden="true">
        {highlights.map((h) =>
          h.rects.map((r, i) => (
            <span key={h.id + i} className="pdf-hl" title={t("Clic per treure el subratllat")} style={{ left: `${r[0] * 100}%`, top: `${r[1] * 100}%`, width: `${r[2] * 100}%`, height: `${r[3] * 100}%`, background: h.color }} onClick={() => onRemove(h.id)} />
          )),
        )}
      </div>
      <div className="textLayer" ref={text} />
      <span className="pdf-pno">{n}</span>
    </div>
  );
}

export function PdfView({ path }: { path: string }) {
  const showToast = useStore((s) => s.showToast);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<PageSize[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [avail, setAvail] = useState(800);
  const [page, setPage] = useState(1);
  const [hls, setHls] = useState<Highlight[]>([]);
  const [sel, setSel] = useState<{ x: number; y: number; page: number; rects: Rect[]; text: string } | null>(null);
  const [panel, setPanel] = useState(true);
  const scroller = useRef<HTMLDivElement>(null);
  const notesPath = useMemo(() => notesPathFor(path), [path]);
  const name = (path.split("/").pop() || "").replace(/\.pdf$/i, "");

  // Obrir el PDF i els subratllats que ja tingui.
  useEffect(() => {
    let alive = true;
    let pdf: PDFDocumentProxy | null = null;
    setDoc(null);
    setErr(null);
    setHls([]);
    void (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
        pdfjs.GlobalWorkerOptions.workerSrc = worker;
        const data = b64ToBytes(await api.readDocx(path));
        pdf = await pdfjs.getDocument({ data, useSystemFonts: true }).promise;
        const ss: PageSize[] = [];
        for (let i = 1; i <= pdf.numPages; i++) {
          const v = (await pdf.getPage(i)).getViewport({ scale: 1 });
          ss.push({ w: v.width, h: v.height });
        }
        if (!alive) return;
        setSizes(ss);
        setDoc(pdf);
      } catch (e) {
        if (alive) setErr(errMsg(e));
      }
      try {
        const front = parseDoc(await api.read(notesPath)).front;
        if (alive) setHls(readHighlights(front.highlights));
      } catch {
        /* encara no hi ha notes */
      }
    })();
    return () => {
      alive = false;
      void pdf?.loadingTask.destroy();
    };
  }, [path, notesPath]);

  // Amplada disponible: les pàgines s'ajusten a l'amplada (× zoom).
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAvail(Math.max(300, el.clientWidth - 64)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const width = Math.round(Math.min(avail, 900) * zoom);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const mid = el.getBoundingClientRect().top + el.clientHeight / 3;
    for (const p of el.querySelectorAll<HTMLElement>(".pdf-page")) {
      const r = p.getBoundingClientRect();
      if (r.top <= mid && r.bottom >= mid) {
        setPage(Number(p.dataset.page));
        break;
      }
    }
    setSel(null);
  };

  const goTo = (n: number) => scroller.current?.querySelector(`.pdf-page[data-page="${n}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" });

  /** Desa els subratllats al document de notes (i hi afegeix la cita nova, si n'hi ha). */
  const save = useCallback(
    async (next: Highlight[], added?: Highlight) => {
      setHls(next);
      try {
        let front: Record<string, unknown>;
        let body: string;
        try {
          const d = parseDoc(await api.read(notesPath));
          front = d.front;
          body = d.body;
        } catch {
          const d = parseDoc(newDocContent(t("Notes de {name}", { name }), "", { pdf: path }));
          front = d.front;
          body = `${t("Subratllats de «{name}». Pots escriure-hi el que vulguis: només es tornen a pintar els subratllats.", { name })}\n\n`;
        }
        if (added) body = `${body.replace(/\s*$/, "")}\n\n> ${added.text.replace(/\s+/g, " ").trim()}\n>\n> — ${t("p. {n}", { n: added.page })}\n`;
        front = { ...front, pdf: path, highlights: next.map((h) => ({ id: h.id, page: h.page, color: h.color, text: h.text, rects: h.rects })), updated: new Date().toISOString() };
        const existed = await api.read(notesPath).then(
          () => true,
          () => false,
        );
        await api.write(notesPath, serializeDoc(front, body));
        if (!existed) void useStore.getState().refreshTree();
      } catch (e) {
        showToast(t("No s'han pogut desar les notes: {e}", { e: errMsg(e) }), undefined, undefined, true);
      }
    },
    [notesPath, path, name, showToast],
  );

  // En deixar anar el ratolí sobre el text: si hi ha selecció, la barra per subratllar-la.
  const onMouseUp = () => {
    const s = window.getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) return setSel(null);
    const range = s.getRangeAt(0);
    const startPage = (range.startContainer.parentElement ?? (range.startContainer as HTMLElement)).closest?.(".pdf-page") as HTMLElement | null;
    if (!startPage) return setSel(null);
    const pr = startPage.getBoundingClientRect();
    const rects = mergeRects(
      [...range.getClientRects()]
        .filter((r) => r.top >= pr.top - 2 && r.bottom <= pr.bottom + 2)
        .map((r) => [(r.left - pr.left) / pr.width, (r.top - pr.top) / pr.height, r.width / pr.width, r.height / pr.height] as Rect),
    );
    const txt = s.toString().replace(/\s+/g, " ").trim();
    if (!rects.length || !txt) return setSel(null);
    const last = range.getBoundingClientRect();
    const host = scroller.current!.getBoundingClientRect();
    setSel({ x: last.left + last.width / 2 - host.left, y: last.bottom - host.top + scroller.current!.scrollTop + 8, page: Number(startPage.dataset.page), rects, text: txt });
  };

  const addHl = (color: string) => {
    if (!sel) return;
    const h: Highlight = { id: Math.random().toString(36).slice(2, 9), page: sel.page, rects: sel.rects, text: sel.text, color };
    void save([...hls, h], h);
    window.getSelection()?.removeAllRanges();
    setSel(null);
  };

  const copyQuote = (h: { text: string; page: number }) => {
    void navigator.clipboard?.writeText(`«${h.text}» (${name}, ${t("p. {n}", { n: h.page })})`);
    showToast(t("Cita copiada: enganxa-la al document"));
  };

  const remove = (id: string) => {
    const h = hls.find((x) => x.id === id);
    void save(hls.filter((x) => x.id !== id));
    showToast(t("Subratllat tret"), t("Desfés"), () => h && void save([...hls.filter((x) => x.id !== id), h]));
  };

  const sorted = [...hls].sort((a, b) => a.page - b.page || a.rects[0][1] - b.rects[0][1]);

  return (
    <main id="text" tabIndex={-1} className="main pdf-main">
      <div className="topbar pdf-bar">
        <span className="crumb">
          <Icon name="pdf" /> {name}
        </span>
        <span className="pdf-nav">
          {doc && t("Pàgina {n} de {total}", { n: page, total: doc.numPages })}
        </span>
        <span className="pdf-tools">
          <button className="hbtn" title={t("Redueix")} aria-label={t("Redueix")} onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.1) * 10) / 10))}>
            −
          </button>
          <button className="hbtn zl" title={t("Ajusta a l'amplada")} onClick={() => setZoom(1)}>
            {Math.round(zoom * 100)}%
          </button>
          <button className="hbtn" title={t("Amplia")} aria-label={t("Amplia")} onClick={() => setZoom((z) => Math.min(3, Math.round((z + 0.1) * 10) / 10))}>
            +
          </button>
          <button className={`hbtn ${panel ? "on" : ""}`} title={t("Subratllats")} aria-label={t("Subratllats")} aria-pressed={panel} onClick={() => setPanel(!panel)}>
            <Icon name="highlight" />
            {hls.length > 0 && <span className="pdf-count">{hls.length}</span>}
          </button>
        </span>
      </div>
      <div className="pdf-body">
        <div className="pdf-scroll" ref={scroller} onScroll={onScroll} onMouseUp={onMouseUp}>
          {err && <p className="pdf-err">{t("No s'ha pogut obrir el PDF: {e}", { e: err })}</p>}
          {!doc && !err && <p className="pdf-wait">{t("Obrint el PDF…")}</p>}
          {doc && sizes.map((s, i) => <PdfPage key={i} doc={doc} n={i + 1} size={s} width={width} highlights={hls.filter((h) => h.page === i + 1)} onRemove={remove} />)}
          {sel && (
            <div className="pdf-selbar" style={{ left: sel.x, top: sel.y }} onMouseDown={(e) => e.preventDefault()} onMouseUp={(e) => e.stopPropagation()}>
              {HL_COLORS.map((c) => (
                <button key={c} className="pdf-sw" style={{ background: c }} title={t("Subratlla")} aria-label={t("Subratlla")} onClick={() => addHl(c)} />
              ))}
              <span className="fi-sep" />
              <button className="pdf-cp" onClick={() => (copyQuote(sel), setSel(null))}>
                {t("Copia la cita")}
              </button>
            </div>
          )}
        </div>
        {panel && (
          <aside className="pdf-side" aria-label={t("Subratllats")}>
            <div className="pdf-side-h">
              <b>{t("Subratllats")}</b>
              <button className="btn ghost" onClick={() => void api.read(notesPath).then(() => useStore.getState().openDoc(notesPath), () => showToast(t("Encara no hi ha notes: subratlla algun tros del PDF.")))}>
                {t("Obre les notes")}
              </button>
            </div>
            {!sorted.length && <p className="hint">{t("Selecciona text del PDF i tria un color per subratllar-lo. Els subratllats es desen a «{f}».", { f: notesPath.split("/").pop() ?? "" })}</p>}
            {sorted.map((h) => (
              <div key={h.id} className="pdf-note" style={{ borderLeftColor: h.color }}>
                <button className="pdf-note-t" onClick={() => goTo(h.page)} title={t("Ves a la pàgina {n}", { n: h.page })}>
                  {h.text}
                </button>
                <div className="pdf-note-a">
                  <span>{t("p. {n}", { n: h.page })}</span>
                  <button className="hbtn" title={t("Copia la cita")} aria-label={t("Copia la cita")} onClick={() => copyQuote(h)}>
                    <Icon name="copy" />
                  </button>
                  <button className="hbtn" title={t("Treu el subratllat")} aria-label={t("Treu el subratllat")} onClick={() => remove(h.id)}>
                    <Icon name="x" />
                  </button>
                </div>
              </div>
            ))}
          </aside>
        )}
      </div>
    </main>
  );
}
