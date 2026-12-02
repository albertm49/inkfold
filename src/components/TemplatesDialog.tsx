// Finestra «Document des d'una plantilla»: cada plantilla es veu en petit, amb la portada tal com quedarà.
import { useMemo } from "react";
import { docTemplates, type DocTemplate } from "../lib/docTemplates";
import { isShape, SHAPE_SIZE, shapeInk, shapeSvg, textAlignOf, isTextBox, type ShapeKind } from "../lib/shapes";
import { readPage } from "../lib/page";
import { fontStack } from "../lib/fonts";
import { useStore } from "../store";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { t } from "../i18n";

const W = 150; // amplada de la miniatura en px (un full A4)
const K = W / 210;

function Preview({ tp }: { tp: DocTemplate }) {
  const cfg = readPage(tp.page);
  const all = [...tp.boxes].filter((b) => b.page === 1 && isShape(b.shape)).sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
  const draw = (list: typeof all) =>
    list.map((b, i) => {
      const h = b.h || SHAPE_SIZE[b.shape as ShapeKind].h;
      return (
        <div key={i} className="tp-shape" style={{ left: b.x * K, top: b.y * K, width: b.w * K, height: h * K, transform: b.rot ? `rotate(${b.rot}deg)` : undefined, opacity: b.op ?? 1 }}>
          <div className="tp-svg" dangerouslySetInnerHTML={{ __html: shapeSvg({ shape: b.shape as ShapeKind, w: b.w, h, fill: b.fill, stroke: b.stroke, sw: b.sw }) }} />
          {b.text && b.shape !== "line" && (
            <div className="tp-text" style={{ color: shapeInk(b), fontSize: Math.max(2, ((b.fs || 18) * 25.4 * K) / 72), fontWeight: b.bold ? 700 : undefined, alignItems: isTextBox(b) ? "flex-start" : "center", padding: isTextBox(b) ? "0.1em 0" : undefined, textAlign: textAlignOf(b.ta), justifyContent: b.ta === "l" ? "flex-start" : b.ta === "r" ? "flex-end" : "center", fontFamily: fontStack(cfg.hfont) }}>
              {b.text}
            </div>
          )}
        </div>
      );
    });
  // Ratlles grises on anirà el text (si la primera pàgina no és només portada).
  const cover = tp.body.trimStart().startsWith("---pagebreak---");
  const lines = cover ? [] : Array.from({ length: 14 }, (_, i) => i);
  return (
    <div className="tp-page" style={{ width: W, height: W * (297 / 210) }} aria-hidden="true">
      {draw(all.filter((b) => b.back))}
      {!cover && cfg.showTitle && <div className="tp-title" style={{ left: cfg.m.l * K, top: cfg.m.t * K, width: (210 - cfg.m.l - cfg.m.r) * K * 0.7, background: cfg.hcolor }} />}
      {lines.map((i) => (
        <div key={i} className="tp-line" style={{ left: cfg.m.l * K, top: (cfg.m.t + (cfg.showTitle ? 18 : 6) + i * 9) * K, width: (210 - cfg.m.l - cfg.m.r) * K * (i % 4 === 3 ? 0.6 : 1) }} />
      ))}
      {draw(all.filter((b) => !b.back))}
    </div>
  );
}

export function TemplatesDialog({ onClose }: { onClose: () => void }) {
  const list = useMemo(() => docTemplates(), []);
  const pick = (id: string) => void useStore.getState().newFromTemplate(id);
  return (
    <Dialog className="modal tp-dlg" labelledBy="tpTitle" onClose={onClose}>
      <button className="xbtn" title={t("Tanca")} aria-label={t("Tanca")} onClick={onClose}>
        <Icon name="x" />
      </button>
      <h2 id="tpTitle">{t("Document des d'una plantilla")}</h2>
      <p className="muted">{t("Tria un punt de partida. Després pots canviar-ho tot: textos, colors, formes i estil de pàgina.")}</p>
      <div className="tp-grid">
        <button type="button" className="tp-card" onClick={() => (onClose(), void useStore.getState().newDoc())}>
          <div className="tp-page blank" style={{ width: W, height: W * (297 / 210) }} aria-hidden="true">
            <Icon name="plus" />
          </div>
          <b>{t("En blanc")}</b>
          <span>{t("Un document buit.")}</span>
        </button>
        {list.map((tp) => (
          <button key={tp.id} type="button" className="tp-card" onClick={() => pick(tp.id)}>
            <Preview tp={tp} />
            <b>{tp.name}</b>
            <span>{tp.desc}</span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}
