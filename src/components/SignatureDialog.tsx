// Signatura visual: dibuixada amb el ratolí o el trackpad, pujada com a imatge, o triada de les desades.
// No té validesa legal (això serà la signatura digital amb certificat, a la Fase 5), i ho diu.
import { useEffect, useRef, useState } from "react";
import { api, errMsg, type SavedSignature } from "../lib/api";
import { t } from "../i18n";
import { useStore } from "../store";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";

export type SigResult = { png: string | null; src: string | null; name: string; role: string; place: string; date: string; save: boolean };
type Initial = { src: string; data: string | null; name: string; role: string; place: string; date: string } | null;
type Tab = "draw" | "upload" | "saved";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const INK = "#1f2a44";

/** Retalla l'espai buit (transparent) del voltant i torna un PNG en base64 (sense el prefix data:). */
function trimmed(c: HTMLCanvasElement): string | null {
  const ctx = c.getContext("2d")!;
  const { width: w, height: h } = c;
  const px = ctx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (px[(y * w + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  const pad = 8;
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad);
  y1 = Math.min(h - 1, y1 + pad);
  const out = document.createElement("canvas");
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out.getContext("2d")!.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL("image/png").split(",")[1];
}

/** Qualsevol imatge (JPG, PNG…) passada a PNG, amb una mida raonable per a una signatura. */
function toPng(dataUrl: string): Promise<string> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1200 / img.naturalWidth, 500 / img.naturalHeight);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL("image/png").split(",")[1]);
    };
    img.onerror = () => rej(new Error(t("No s'ha pogut llegir la imatge")));
    img.src = dataUrl;
  });
}

function DrawPad({ onChange }: { onChange: (has: boolean) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number; w: number } | null>(null);
  const [has, setHas] = useState(false);
  useEffect(() => {
    const c = ref.current!;
    const r = c.getBoundingClientRect();
    const dpr = Math.max(2, window.devicePixelRatio || 1);
    c.width = Math.round(r.width * dpr);
    c.height = Math.round(r.height * dpr);
    const ctx = c.getContext("2d")!;
    ctx.scale(dpr, dpr);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = INK;
  }, []);
  const pt = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const clear = () => {
    const c = ref.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setHas(false);
    onChange(false);
  };
  return (
    <div className="sigpad-wrap">
      <canvas
        ref={ref}
        className="sigpad"
        data-sigpad
        aria-label={t("Espai per dibuixar la signatura")}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          last.current = { ...pt(e), w: 2.2 };
        }}
        onPointerMove={(e) => {
          const l = last.current;
          if (!l) return;
          const p = pt(e);
          const d = Math.hypot(p.x - l.x, p.y - l.y);
          if (d < 0.8) return;
          // Traç més prim com més ràpid: s'assembla més a una ploma.
          const pressure = e.pressure && e.pressure !== 0.5 ? e.pressure : 0.5;
          const w = Math.max(1.1, Math.min(3.4, 1.3 + pressure * 2.6 - d * 0.035));
          const ctx = ref.current!.getContext("2d")!;
          ctx.lineWidth = (l.w + w) / 2;
          ctx.beginPath();
          ctx.moveTo(l.x, l.y);
          ctx.quadraticCurveTo(l.x, l.y, (l.x + p.x) / 2, (l.y + p.y) / 2);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          last.current = { ...p, w };
          if (!has) {
            setHas(true);
            onChange(true);
          }
        }}
        onPointerUp={() => (last.current = null)}
        onPointerCancel={() => (last.current = null)}
      />
      <div className="sigpad-line" aria-hidden="true" />
      {!has && <span className="sigpad-hint">{t("Signa aquí amb el ratolí o el trackpad")}</span>}
      <button type="button" className="btn ghost sm" onClick={clear} disabled={!has}>
        {t("Esborra|dibuix")}
      </button>
    </div>
  );
}

export function SignatureDialog({ initial, onClose, onDone }: { initial: Initial; onClose: () => void; onDone: (r: SigResult) => void }) {
  const showToast = useStore((s) => s.showToast);
  const [tab, setTab] = useState<Tab>(initial ? "upload" : "draw");
  const [hasDrawing, setHasDrawing] = useState(false);
  const [upload, setUpload] = useState<string | null>(initial?.data ?? null); // URL de dades
  const [saved, setSaved] = useState<SavedSignature[] | null>(null);
  const [picked, setPicked] = useState<SavedSignature | null>(null);
  const [name, setName] = useState(initial?.name ?? "");
  const [role, setRole] = useState(initial?.role ?? "");
  const [place, setPlace] = useState(initial?.place ?? "");
  const [date, setDate] = useState(initial?.date || today());
  const [keep, setKeep] = useState(!initial);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void api
      .listSignatures()
      .then((l) => {
        setSaved(l);
        if (l.length && !initial) setTab("saved");
      })
      .catch(() => setSaved([]));
  }, [initial]);

  const fileInput = useRef<HTMLInputElement>(null);
  const onFile = (f: File | undefined) => {
    if (!f) return;
    if (!/^image\//.test(f.type)) return showToast(t("Això no és una imatge"), undefined, undefined, true);
    const r = new FileReader();
    r.onload = () => {
      setUpload(String(r.result));
      setKeep(true);
    };
    r.readAsDataURL(f);
  };

  const ready = tab === "draw" ? hasDrawing : tab === "upload" ? !!upload : !!picked;

  const done = async () => {
    setBusy(true);
    try {
      let png: string | null = null;
      if (tab === "draw") {
        const c = box.current?.querySelector<HTMLCanvasElement>("canvas[data-sigpad]");
        png = c ? trimmed(c) : null;
        if (!png) return showToast(t("Dibuixa la signatura abans de continuar"));
      } else if (tab === "upload") {
        if (upload && upload === initial?.data) png = null; // la mateixa imatge: no cal tornar-la a desar
        else if (upload) png = await toPng(upload);
      } else if (picked) {
        png = picked.data.split(",")[1];
      }
      onDone({ png, src: png ? null : (initial?.src ?? null), name: name.trim(), role: role.trim(), place: place.trim(), date, save: keep && tab !== "saved" && !!png });
    } catch (e) {
      showToast(t("No s'ha pogut preparar la signatura: {err}", { err: errMsg(e) }), undefined, undefined, true);
    } finally {
      setBusy(false);
    }
  };

  const tabs: [Tab, string][] = [
    ["draw", t("Dibuixa-la")],
    ["upload", t("Des d'una imatge")],
    ["saved", `${t("Desades")}${saved?.length ? ` (${saved.length})` : ""}`],
  ];

  return (
    <Dialog className="modal sigdlg" labelledBy="sigTitle" onClose={onClose}>
      <div ref={box}>
        <button className="xbtn" title={t("Tanca")} aria-label={t("Tanca")} onClick={onClose}>
          <Icon name="x" />
        </button>
        <h2 id="sigTitle">{initial ? t("Edita la signatura") : t("Afegeix una signatura")}</h2>
        <p className="muted">{t("És una signatura visual, com una signatura escanejada: no té validesa legal com la signatura digital amb certificat.")}</p>

        <div className="seg sig-tabs" role="tablist" aria-label={t("Com vols afegir la signatura")}>
          {tabs.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
              {l}
            </button>
          ))}
        </div>

        <div className="sig-body" role="tabpanel">
          {tab === "draw" && <DrawPad onChange={setHasDrawing} />}
          {tab === "upload" && (
            <div className="sig-upload">
              {upload ? <img src={upload} alt={t("Signatura triada")} /> : <span className="hint">{t("Una foto o un escaneig de la signatura, millor amb fons blanc o transparent.")}</span>}
              <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
              <button type="button" className="btn ghost" onClick={() => fileInput.current?.click()}>
                <Icon name="image" /> {upload ? t("Tria'n una altra") : t("Tria una imatge")}
              </button>
            </div>
          )}
          {tab === "saved" &&
            (saved == null ? (
              <span className="hint">{t("Carregant…")}</span>
            ) : saved.length === 0 ? (
              <span className="hint">{t("Encara no n'has desada cap. Quan en dibuixis una, marca «Desa-la per a altres documents».")}</span>
            ) : (
              <div className="sig-saved" role="radiogroup" aria-label={t("Signatures desades")}>
                {saved.map((s) => (
                  <div key={s.id} className={`sig-card ${picked?.id === s.id ? "on" : ""}`}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={picked?.id === s.id}
                      onClick={() => {
                        setPicked(s);
                        if (s.name) setName(s.name);
                        if (s.role) setRole(s.role);
                        if (s.place) setPlace(s.place);
                      }}
                    >
                      <img src={s.data} alt="" />
                      <span>{s.name || t("Sense nom")}</span>
                    </button>
                    <button
                      type="button"
                      className="sig-del"
                      title={t("Esborra-la de les desades")}
                      aria-label={s.name ? t("Esborra la signatura de {name} de les desades", { name: s.name }) : t("Esborra la signatura sense nom de les desades")}
                      onClick={async () => {
                        await api.deleteSignature(s.id);
                        setSaved((l) => (l ?? []).filter((x) => x.id !== s.id));
                        if (picked?.id === s.id) setPicked(null);
                      }}
                    >
                      <Icon name="x" />
                    </button>
                  </div>
                ))}
              </div>
            ))}
        </div>

        <div className="sig-fields">
          <label>
            {t("Nom")}
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Laia Ferrer" />
          </label>
          <label>
            <span>
              {t("Càrrec")} <small>{t("(opcional)")}</small>
            </span>
            <input type="text" value={role} onChange={(e) => setRole(e.target.value)} placeholder={t("Responsable de projectes")} />
          </label>
          <label>
            <span>
              {t("Lloc")} <small>{t("(opcional)")}</small>
            </span>
            <input type="text" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Barcelona" />
          </label>
          <label>
            {t("Data")}
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        <div className="mfoot">
          {tab !== "saved" ? (
            <label className="chk">
              <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> {t("Desa-la per a altres documents")}
            </label>
          ) : (
            <span />
          )}
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn ghost" onClick={onClose}>
              {t("Cancel·la")}
            </button>
            <button className="btn" disabled={!ready || busy} onClick={() => void done()}>
              {initial ? t("Desa els canvis") : t("Afegeix-la")}
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
