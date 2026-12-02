// «Edita amb la IA»: escrius què vols canviar de la imatge i la IA en fa una versió nova.
// L'original no es toca: la nova es desa com un fitxer a part i substitueix la del document només si ho vols.
import { useEffect, useRef, useState } from "react";
import { editImage, imageProviders, type ImageProvider } from "../lib/aiImage";
import { PROVIDERS } from "../lib/ai";
import { api, errMsg } from "../lib/api";
import { primeAsset, resolveAsset } from "../editor/media";
import { useStore } from "../store";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { t } from "../i18n";

const IDEAS = () => [t("Treu el fons"), t("Fes-la en blanc i negre"), t("Millora la llum i els colors"), t("Fes-la més nítida"), t("Converteix-la en una il·lustració"), t("Treu la persona del fons")];

export function AiImageDialog({ src, onApply, onClose }: { src: string; onApply: (newSrc: string) => void; onClose: () => void }) {
  const [orig, setOrig] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [provs, setProvs] = useState<ImageProvider[] | null>(null);
  const [prov, setProv] = useState<ImageProvider | null>(null);
  const [secs, setSecs] = useState(0);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    void resolveAsset(src).then(setOrig, () => setErr(t("No es troba la imatge: {src}", { src })));
    void imageProviders().then((p) => {
      setProvs(p);
      setProv(p[0] ?? null);
    });
    return () => abort.current?.abort();
  }, [src]);

  useEffect(() => {
    if (!busy) return;
    setSecs(0);
    const id = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [busy]);

  const run = async (instruction = text) => {
    const base = result ?? orig;
    if (!base || !prov || !instruction.trim() || busy) return;
    setBusy(true);
    setErr(null);
    abort.current = new AbortController();
    try {
      const r = await editImage({ dataUrl: base, instruction, provider: prov, signal: abort.current.signal });
      setResult(r.dataUrl);
    } catch (e) {
      if (!abort.current?.signal.aborted) setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    const doc = useStore.getState().current;
    if (!result || !doc) return;
    try {
      const ext = /^data:image\/(png|jpeg|webp)/.exec(result)?.[1]?.replace("jpeg", "jpg") ?? "png";
      const stem = (src.split("/").pop() || "imatge").replace(/\.[^.]+$/, "").replace(/-ia(-\d+)?$/, "");
      const newSrc = await api.saveAsset(doc, `${stem}-ia.${ext}`, result.split(",")[1]);
      primeAsset(newSrc, result);
      onApply(newSrc);
      onClose();
    } catch (e) {
      setErr(errMsg(e));
    }
  };

  return (
    <Dialog className="modal aiimg-dlg" labelledBy="aiImgTitle" onClose={onClose}>
      <button className="xbtn" title={t("Tanca")} aria-label={t("Tanca")} onClick={onClose}>
        <Icon name="x" />
      </button>
      <h2 id="aiImgTitle">{t("Edita la imatge amb la IA")}</h2>
      {provs && !provs.length ? (
        <p className="muted">{t("Per editar imatges cal una clau de Gemini (Google) o d'OpenAI: Claude no fa imatges. Posa-la a la pestanya IA i torna-hi.")}</p>
      ) : (
        <>
          <div className="aiimg-pair">
            <figure>
              {orig ? <img src={orig} alt={t("Original")} /> : <div className="aiimg-ph" />}
              <figcaption>{t("Original")}</figcaption>
            </figure>
            <figure className={busy ? "busy" : ""}>
              {result ? <img src={result} alt={t("Nova versió")} /> : <div className="aiimg-ph">{busy ? t("Fent la imatge… {s} s", { s: secs }) : t("Aquí sortirà la nova versió")}</div>}
              {result && busy && <div className="aiimg-over">{t("Fent la imatge… {s} s", { s: secs })}</div>}
              <figcaption>{result ? t("Nova versió") : " "}</figcaption>
            </figure>
          </div>
          <div className="aiimg-ideas" role="group" aria-label={t("Idees")}>
            {IDEAS().map((i) => (
              <button key={i} type="button" className="chip" disabled={busy || !prov} onClick={() => (setText(i), void run(i))}>
                {i}
              </button>
            ))}
          </div>
          <form
            className="aiimg-ask"
            onSubmit={(e) => {
              e.preventDefault();
              void run();
            }}
          >
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={result ? t("Un altre canvi sobre la nova versió…") : t("Què vols canviar? Ex.: posa-hi un cel de posta de sol")}
              aria-label={t("Què vols canviar de la imatge")}
            />
            {busy ? (
              <button type="button" className="btn ghost" onClick={() => abort.current?.abort()}>
                {t("Atura")}
              </button>
            ) : (
              <button type="submit" className="btn" disabled={!text.trim() || !prov || !orig}>
                <Icon name="sparkle" />
                {t("Edita")}
              </button>
            )}
          </form>
          {provs && provs.length > 1 && (
            <label className="aiimg-prov">
              {t("Amb")}
              <select value={prov ?? ""} onChange={(e) => setProv(e.target.value as ImageProvider)}>
                {provs.map((p) => (
                  <option key={p} value={p}>
                    {PROVIDERS[p].name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {err && (
            <p className="aiimg-err" role="alert">
              {err}
            </p>
          )}
          <div className="aiimg-actions">
            {result && !busy && (
              <button type="button" className="btn ghost" onClick={() => setResult(null)}>
                {t("Torna a l'original")}
              </button>
            )}
            <button type="button" className="btn" disabled={!result || busy} onClick={() => void apply()}>
              {t("Fes servir la nova versió")}
            </button>
          </div>
          <p className="hint">{t("L'original no s'esborra: la nova versió es desa com una imatge a part.")}</p>
        </>
      )}
    </Dialog>
  );
}
