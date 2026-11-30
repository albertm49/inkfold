// Mode presentació: a pantalla completa, una diapositiva rere l'altra.
// → / espai / clic: endavant · ← : enrere · Inici / Fi · N: notes de l'orador · Esc: surt.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { slideSize, type DeckCfg, type Slide } from "../lib/slides";
import { SlideView } from "./SlideView";

export function Presenter({ slides, cfg, start, onClose }: { slides: Slide[]; cfg: DeckCfg; start: number; onClose: (i: number) => void }) {
  const [i, setI] = useState(Math.min(start, slides.length - 1));
  const [notes, setNotes] = useState(false);
  const [scale, setScale] = useState(1);
  const ref = useRef<HTMLDivElement>(null);
  const iRef = useRef(i);
  iRef.current = i;
  const { W, H } = slideSize(cfg.ratio);

  useLayoutEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [W, H]);

  useEffect(() => {
    const el = ref.current;
    el?.focus();
    el?.requestFullscreen?.().catch(() => {});
    const onFs = () => {
      if (!document.fullscreenElement) onClose(iRef.current);
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = (d: number) => setI((n) => Math.max(0, Math.min(slides.length - 1, n + d)));
  const onKey = (e: React.KeyboardEvent) => {
    const k = e.key;
    if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(k)) go(1);
    else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(k)) go(-1);
    else if (k === "Home") setI(0);
    else if (k === "End") setI(slides.length - 1);
    else if (k.toLowerCase() === "n") setNotes((v) => !v);
    else if (k === "Escape") onClose(iRef.current);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const s = slides[i];
  return (
    <div ref={ref} className="presenter" tabIndex={-1} role="dialog" aria-label="Presentació" onKeyDown={onKey} onClick={() => go(1)} onContextMenu={(e) => (e.preventDefault(), go(-1))}>
      <div className="presenter-slide">{s && <SlideView slide={s} cfg={cfg} scale={scale} />}</div>
      <div className="presenter-bar" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => go(-1)} aria-label="Anterior">
          ←
        </button>
        <span>
          {i + 1} / {slides.length}
        </span>
        <button onClick={() => go(1)} aria-label="Següent">
          →
        </button>
        <button onClick={() => setNotes((v) => !v)} aria-pressed={notes}>
          Notes (N)
        </button>
        <button onClick={() => onClose(iRef.current)}>Surt (Esc)</button>
      </div>
      {notes && s?.notes && (
        <div className="presenter-notes" onClick={(e) => e.stopPropagation()}>
          {s.notes}
        </div>
      )}
    </div>
  );
}
