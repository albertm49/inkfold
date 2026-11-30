// Mode presentació: a pantalla completa, una diapositiva rere l'altra.
// → / espai / clic: endavant · ← : enrere · Inici / Fi · N: notes de l'orador · S: vista de l'orador · Esc: surt.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { slideSize, type DeckCfg, type Slide } from "../lib/slides";
import { SlideView } from "./SlideView";
import { t } from "../i18n";
import { closeSpeakerWindow, EV_CLOSE, EV_GO, EV_READY, EV_STATE, inTauri, openSpeakerWindow, SPEAKER_LABEL } from "../lib/speaker";

export function Presenter({ slides, cfg, start, onClose, doc }: { slides: Slide[]; cfg: DeckCfg; start: number; onClose: (i: number) => void; doc: string }) {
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
  const externalRef = useRef(false);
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
      // Amb la vista de l'orador en una altra finestra, sortir de la pantalla completa no acaba la presentació.
      if (!document.fullscreenElement && !externalRef.current) onClose(iRef.current);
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

  // Vista de l'orador en una altra finestra: se li envia l'estat i n'arriben les ordres.
  const [external, setExternal] = useState(false);
  externalRef.current = external;
  const goRef = useRef(go);
  goRef.current = go;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const sendState = () => {
    if (!external) return;
    void import("@tauri-apps/api/event").then(({ emitTo }) => emitTo(SPEAKER_LABEL, EV_STATE, { slides, cfg, i: iRef.current, doc, t0 }));
  };
  useEffect(sendState, [external, i, slides, cfg, doc, t0]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!external) return;
    const uns: (() => void)[] = [];
    void import("@tauri-apps/api/event").then(async ({ listen }) => {
      uns.push(
        await listen<number | "start" | "end">(EV_GO, (e) => {
          const d = e.payload;
          if (d === "start") (setDir(-1), setI(0));
          else if (d === "end") (setDir(1), setI(slides.length - 1));
          else goRef.current(d);
        }),
        await listen(EV_READY, () => sendStateRef.current()),
        await listen(EV_CLOSE, () => closeRef.current(iRef.current)),
      );
    });
    return () => uns.forEach((u) => u());
  }, [external, slides.length]);
  const sendStateRef = useRef(sendState);
  sendStateRef.current = sendState;
  useEffect(() => () => void closeSpeakerWindow(), []);
  const openExternal = async () => {
    try {
      await openSpeakerWindow();
      setExternal(true);
      setSpeaker(false);
      // La presentació torna a tenir el teclat quan s'hi fa clic; mentrestant mana la finestra de l'orador.
    } catch {
      setSpeaker(true);
    }
  };

  const s = slides[i];
  const secs = Math.max(0, Math.floor((now - t0) / 1000));
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

  const bar = (
    <div className="presenter-bar" onClick={(e) => e.stopPropagation()}>
      <button onClick={() => go(-1)} aria-label={t("Anterior")}>
        ←
      </button>
      <span>
        {i + 1} / {slides.length}
      </span>
      <button onClick={() => go(1)} aria-label={t("Següent")}>
        →
      </button>
      {!speaker && (
        <button onClick={() => setNotes((v) => !v)} aria-pressed={notes}>
          {t("Notes (N)")}
        </button>
      )}
      <button onClick={() => setSpeaker((v) => !v)} aria-pressed={speaker}>
        {t("Vista de l'orador (S)")}
      </button>
      {inTauri() && !external && <button onClick={() => void openExternal()} title={t("Per a una segona pantalla: la presentació aquí, i les notes i el temps en una altra finestra")}>{t("En una altra finestra")}</button>}
      <button onClick={() => onClose(iRef.current)}>{t("Surt (Esc)")}</button>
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
      aria-label={speaker ? t("Vista de l'orador") : t("Presentació")}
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
              <button onClick={() => (setT0(Date.now()), setNow(Date.now()))}>{t("Torna a zero")}</button>
            </div>
            <div className="spk-lbl">{t("Següent")}</div>
            {next ? <SlideView slide={next} cfg={cfg} scale={Math.min((window.innerWidth * 0.3) / W, (window.innerHeight * 0.3) / H)} /> : <div className="spk-end">{t("És l'última diapositiva")}</div>}
            <div className="spk-lbl">{t("Notes")}</div>
            <div className="spk-notes">{s?.notes || t("Aquesta diapositiva no té notes.")}</div>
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
