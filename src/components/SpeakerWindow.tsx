// Finestra de la vista de l'orador (s'obre des del mode presentació). Rep l'estat de la finestra principal
// i li envia les ordres (endavant, enrere, surt).
import { emitTo, listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { setAssetResolver } from "../editor/media";
import { slideSize } from "../lib/slides";
import { EV_CLOSE, EV_GO, EV_READY, EV_STATE, type SpeakerState } from "../lib/speaker";
import { SlideView } from "./SlideView";
import { t } from "../i18n";

export function SpeakerWindow() {
  const [st, setSt] = useState<SpeakerState | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [t0, setT0] = useState<number | null>(null);
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    const r = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", r);
    let un: (() => void) | undefined;
    void listen<SpeakerState>(EV_STATE, (e) => {
      setAssetResolver(e.payload.doc, (src) => api.readAsset(e.payload.doc, src));
      setSt(e.payload);
    }).then((u) => {
      un = u;
      void emitTo("main", EV_READY, null);
    });
    return () => {
      clearInterval(t);
      window.removeEventListener("resize", r);
      un?.();
    };
  }, []);

  const go = (d: number | "start" | "end") => void emitTo("main", EV_GO, d);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const k = e.key;
      if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(k)) go(1);
      else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(k)) go(-1);
      else if (k === "Home") go("start");
      else if (k === "End") go("end");
      else if (k === "Escape") void emitTo("main", EV_CLOSE, null);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  if (!st) return <div className="presenter speaker spk-win"><p className="spk-end">{t("Esperant la presentació…")}</p></div>;
  const { W, H } = slideSize(st.cfg.ratio);
  const s = st.slides[st.i];
  const next = st.slides[st.i + 1];
  const secs = Math.max(0, Math.floor((now - (t0 ?? st.t0)) / 1000));
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  return (
    <div className="presenter speaker spk-win" role="main" aria-label={t("Vista de l'orador")}>
      <div className="spk-main" onClick={() => go(1)}>
        {s && <SlideView slide={s} cfg={st.cfg} scale={Math.min((size.w * 0.6) / W, (size.h * 0.72) / H)} />}
      </div>
      <div className="spk-side">
        <div className="spk-clock">
          <b>{clock}</b>
          <button onClick={() => setT0(Date.now())}>{t("Torna a zero")}</button>
        </div>
        <div className="spk-lbl">{t("Següent")}</div>
        {next ? <SlideView slide={next} cfg={st.cfg} scale={Math.min((size.w * 0.3) / W, (size.h * 0.3) / H)} /> : <div className="spk-end">{t("És l'última diapositiva")}</div>}
        <div className="spk-lbl">{t("Notes")}</div>
        <div className="spk-notes">{s?.notes || t("Aquesta diapositiva no té notes.")}</div>
      </div>
      <div className="presenter-bar">
        <button onClick={() => go(-1)} aria-label={t("Anterior")}>
          ←
        </button>
        <span>
          {st.i + 1} / {st.slides.length}
        </span>
        <button onClick={() => go(1)} aria-label={t("Següent")}>
          →
        </button>
        <button onClick={() => void emitTo("main", EV_CLOSE, null)}>{t("Acaba la presentació (Esc)")}</button>
      </div>
    </div>
  );
}
