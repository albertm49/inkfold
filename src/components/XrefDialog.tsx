// Tria la figura o la taula que vols citar al text: s'hi posa «la figura 3», que es renumera sola.
import { useMemo, useState } from "react";
import { captionEntries, capWord, labelFrom } from "../editor/caption";
import { fold } from "../lib/doc";
import { useStore } from "../store";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { t } from "../i18n";

export function XrefDialog({ onClose }: { onClose: () => void }) {
  const editor = useStore((s) => s.editor);
  const [q, setQ] = useState("");
  const all = useMemo(() => (editor ? captionEntries(editor.state.doc) : []), [editor]);
  const shown = all.filter((e) => !q.trim() || fold(`${capWord(e.kind)} ${e.num} ${e.text}`, true, false).includes(fold(q.trim(), true, false)));
  const pick = (i: number) => {
    const e = shown[i];
    if (!editor || !e) return;
    const used = (l: string) => {
      let u = false;
      editor.state.doc.descendants((n) => {
        if (n.type.name === "xref" && n.attrs.kind === e.kind && n.attrs.label === l) u = true;
        return !u;
      });
      return u;
    };
    if (e.text && /^(figura|taula)(-\d+)?$/.test(e.label) && !used(e.label)) {
      // L'etiqueta genèrica es canvia per una que digui de què és (al fitxer s'entén millor: @fig:arquitectura).
      const label = labelFrom(e.text, new Set(all.map((x) => x.label)));
      editor.view.dispatch(editor.state.tr.setNodeMarkup(e.pos, undefined, { ...editor.state.doc.nodeAt(e.pos)!.attrs, label }));
      e.label = label;
    }
    if (!e.label) {
      // Un peu sense etiqueta (escrit a mà al fitxer): se li'n posa una perquè la referència el trobi.
      const label = `${e.kind}-${e.num}`;
      editor.view.dispatch(editor.state.tr.setNodeMarkup(e.pos, undefined, { ...editor.state.doc.nodeAt(e.pos)!.attrs, label }));
      e.label = label;
    }
    editor.chain().focus().insertContent([{ type: "xref", attrs: { kind: e.kind, label: e.label } }, { type: "text", text: " " }]).run();
    onClose();
  };
  return (
    <Dialog className="modal xref-dlg" labelledBy="xrefTitle" onClose={onClose}>
      <button className="xbtn" title={t("Tanca")} aria-label={t("Tanca")} onClick={onClose}>
        <Icon name="x" />
      </button>
      <h2 id="xrefTitle">{t("Referència a una figura, taula o equació")}</h2>
      <p className="muted">{t("Al text es veurà «la figura 3», i el número canvia sol si mous o afegeixes figures.")}</p>
      {all.length > 4 && <input className="tg-q" type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && pick(0)} placeholder={t("Cerca per número o text")} aria-label={t("Cerca una figura o taula")} />}
      {!all.length && <p className="hint">{t("Encara no hi ha cap peu de figura ni de taula. Afegeix-ne un des de la barra d'una imatge o amb el menú +.")}</p>}
      <div className="xref-list">
        {shown.map((e, i) => (
          <button key={`${e.kind}${e.num}`} className="tg-doc" autoFocus={i === 0 && all.length <= 4} onClick={() => pick(i)}>
            <Icon name={e.kind === "eq" ? "math" : "caption"} />
            <span>
              <b>
                {capWord(e.kind)} {e.num}
              </b>
              <small>{e.text || t("(sense text)")}</small>
            </span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}
