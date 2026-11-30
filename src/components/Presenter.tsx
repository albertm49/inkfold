// Mode presentació: a pantalla completa, una diapositiva rere l'altra.
// → / espai / clic: endavant · ← : enrere · Inici / Fi · N: notes de l'orador · S: vista de l'orador · Esc: surt.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { slideSize, type DeckCfg, type Slide } from "../lib/slides";
import { SlideView } from "./SlideView";

export function Presenter({ slides, cfg, start, onClose }: { slides: Slide[]; cfg: DeckCfg; start: number; onClose: (i: number) => void }) {
  const [i, setI] = useState(Math.min(start, slides.length - 1));
  const [notes, setNotes] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  const [t0, setT0] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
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

  // Direcció de l'últim canvi (per a la transició «Desplaça»).
  const [dir, setDir] = useState(1);
  const go = (d: number) => {
    setDir(d < 0 ? -1 : 1);
    setI((n) => Math.max(0, Math.min(slides.length - 1, n + d)));
  };
  const onKey = (e: React.KeyboardEvent) => {
    const k = e.key;
    if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(k)) go(1);
    else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(k)) go(-1);
    else if (k === "Home") (setDir(-1), setI(0));
    else if (k === "End") (setDir(1), setI(slides.length - 1));
    else if (k.toLowerCase() === "n") setNotes((v) => !v);
    else if (k.toLowerCase() === "s") setSpeaker((v) => !v);
    else if (k === "Escape") onClose(iRef.current);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const s = slides[i];
  const secs = Math.max(0, Math.floor((now - t0) / 1000));
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

  const bar = (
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
      {!speaker && (
        <button onClick={() => setNotes((v) => !v)} aria-pressed={notes}>
          Notes (N)
        </button>
      )}
      <button onClick={() => setSpeaker((v) => !v)} aria-pressed={speaker}>
        Vista de l'orador (S)
      </button>
      <button onClick={() => onClose(iRef.current)}>Surt (Esc)</button>
    </div>
  );
  const next = slides[i + 1];
  // Un sol element per als dos modes: si canviés, se sortiria de la pantalla completa.
  return (
    <div
      ref={ref}
      className={`presenter ${speaker ? "speaker" : ""}`}
      tabIndex={-1}
      role="dialog"
      aria-label={speaker ? "Vista de l'orador" : "Presentació"}
      onKeyDown={onKey}
      onClick={() => !speaker && go(1)}
      onContextMenu={(e) => (e.preventDefault(), go(-1))}
    >
      {speaker ? (
        <>
          <div className="spk-main" onClick={() => go(1)}>
            {s && <SlideView slide={s} cfg={cfg} scale={Math.min((window.innerWidth * 0.6) / W, (window.innerHeight * 0.7) / H)} />}
          </div>
          <div className="spk-side">
            <div className="spk-clock">
              <b>{clock}</b>
              <button onClick={() => (setT0(Date.now()), setNow(Date.now()))}>Torna a zero</button>
            </div>
            <div className="spk-lbl">Següent</div>
            {next ? <SlideView slide={next} cfg={cfg} scale={Math.min((window.innerWidth * 0.3) / W, (window.innerHeight * 0.3) / H)} /> : <div className="spk-end">És l'última diapositiva</div>}
            <div className="spk-lbl">Notes</div>
            <div className="spk-notes">{s?.notes || "Aquesta diapositiva no té notes."}</div>
          </div>
        </>
      ) : (
        <div className="presenter-slide">
          {s && (
            <div key={s.id + ":" + i} className={`ptr tr-${cfg.transition ?? "none"} ${dir < 0 ? "back" : ""}`}>
              <SlideView slide={s} cfg={cfg} scale={scale} />
            </div>
          )}
        </div>
      )}
      {bar}
      {!speaker && notes && s?.notes && (
        <div className="presenter-notes" onClick={(e) => e.stopPropagation()}>
          {s.notes}
        </div>
      )}
    </div>
  );
}
