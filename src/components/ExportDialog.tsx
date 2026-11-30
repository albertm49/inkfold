import { useEffect, useRef, useState } from "react";
import type { PageCfg } from "../lib/page";
import { t } from "../i18n";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";

export type ExportFormat = "pdf" | "docx" | "html" | "md";
export type ExportOpts = { format: ExportFormat; headers: boolean; draft: boolean };

const FORMATS: [ExportFormat, string, string][] = [
  ["pdf", "PDF", t("Idèntic a la vista de pàgina")],
  ["docx", "Word", t("Per editar-lo amb Word, Pages o Google Docs")],
  ["html", "HTML", t("Una pàgina web autònoma, amb les tipografies")],
  ["md", "Markdown", t("El text tal com és, per a qualsevol editor")],
];

type Preview = () => Promise<{ root: HTMLElement; pages: number } | null>;

/** Miniatures dels primers fulls, fetes amb el mateix motor que el PDF. */
function Thumbs({ root, draft, headers }: { root: HTMLElement; draft: boolean; headers: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.replaceChildren();
    const r = root.cloneNode(true) as HTMLElement;
    r.classList.toggle("draft", draft);
    if (!headers) r.querySelectorAll(".pg-head, .pg-foot").forEach((n) => n.remove());
    const pgs = [...r.querySelectorAll<HTMLElement>(":scope > .pg")].slice(0, 3);
    for (const pg of pgs) {
      const w = parseFloat(pg.style.width);
      const h = parseFloat(pg.style.height);
      const k = 150 / h;
      const frame = document.createElement("div");
      frame.className = "thumb";
      frame.style.width = `${w * k}px`;
      frame.style.height = `${h * k}px`;
      const inner = r.cloneNode(false) as HTMLElement;
      inner.classList.remove("print-root");
      inner.classList.add("thumb-root");
      inner.style.transform = `scale(${k})`;
      inner.appendChild(pg);
      frame.appendChild(inner);
      el.appendChild(frame);
    }
  }, [root, draft, headers]);
  return <div className="thumbs" ref={box} aria-hidden="true" />;
}

export function ExportDialog({ cfg, title, preview, onClose, onExport }: { cfg: PageCfg; title: string; preview: Preview; onClose: () => void; onExport: (o: ExportOpts) => void }) {
  const [o, setO] = useState<ExportOpts>({ format: "pdf", headers: true, draft: false });
  const [pv, setPv] = useState<{ root: HTMLElement; pages: number } | null>(null);
  useEffect(() => {
    let alive = true;
    void preview().then((r) => alive && setPv(r));
    return () => {
      alive = false;
    };
    // Només en obrir el diàleg.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const pages = pv?.pages;
  const ext = o.format === "md" ? "md" : o.format;
  const paged = o.format !== "md";
  return (
    <Dialog className="modal" labelledBy="expTitle" onClose={onClose}>
        <button className="xbtn" title={t("Tanca")} aria-label={t("Tanca")} onClick={onClose}>
          <Icon name="x" />
        </button>
        <h2 id="expTitle">{t("Exporta el document")}</h2>
        <p className="muted">
          {pages == null ? t("Calculant les pàgines…") : pages === 1 ? t("1 pàgina") : t("{n} pàgines", { n: pages })} · {t(cfg.size)} {cfg.orient === "v" ? t("vertical") : t("horitzontal")} · {cfg.font} {String(cfg.pt).replace(".", ",")} pt · {t("plantilla {tpl}", { tpl: t(cfg.tpl) })}
        </p>
        {o.format !== "md" && (pv ? <Thumbs root={pv.root} draft={o.draft} headers={o.headers} /> : <div className="thumbs loading" aria-hidden="true" />)}
        <div className="fmt-grid" role="radiogroup" aria-label={t("Format")}>
          {FORMATS.map(([f, n, d]) => (
            <button key={f} role="radio" aria-checked={o.format === f} className={`fmt ${o.format === f ? "on" : ""}`} onClick={() => setO({ ...o, format: f })}>
              <b>{n}</b>
              <small>{d}</small>
            </button>
          ))}
        </div>
        {paged && (
          <div className="exp-opts">
            <label className="chk">
              <input type="checkbox" checked={o.headers} onChange={(e) => setO({ ...o, headers: e.target.checked })} /> {t("Capçaleres, peus i números de pàgina")}
            </label>
            {o.format !== "docx" && (
            <label className="chk">
              <input type="checkbox" checked={o.draft} onChange={(e) => setO({ ...o, draft: e.target.checked })} /> {t("Marca d'aigua «Esborrany»")}
            </label>
            )}
          </div>
        )}
        <div className="mfoot">
          <span className={`muted ${o.format === "pdf" ? "" : "file"}`}>{o.format === "pdf" ? (cfg.size !== "A4" ? t("Al diàleg d'impressió, tria «Desa com a PDF» i la mida {size}.", { size: t(cfg.size) }) : t("Al diàleg d'impressió, tria «Desa com a PDF».")) : `${title || t("Sense títol")}.${ext}`}</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn ghost" onClick={onClose}>
              {t("Cancel·la")}
            </button>
            <button className="btn" autoFocus onClick={() => onExport(o)}>
              {t("Exporta")}
            </button>
          </div>
        </div>
    </Dialog>
  );
}
