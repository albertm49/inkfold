import { useState, type ReactNode } from "react";
import type { NoteFile } from "../lib/api";
import { parseDoc } from "../lib/doc";
import { useStore } from "../store";
import { Icon } from "./Icon";
import { locale, t } from "../i18n";

/** El nom del fitxer és la data: «2026-11-26 091233.md». */
function stamp(n: NoteFile) {
  const m = /(\d{4})-(\d{2})-(\d{2}) (\d{2})(\d{2})/.exec(n.path.split("/").pop() || "");
  const d = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : new Date(n.modified);
  const today = new Date();
  const day0 = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day0(today) - day0(d)) / 864e5);
  const day = diff === 0 ? t("Avui") : diff === 1 ? t("Ahir") : d.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" });
  return { day: day.charAt(0).toUpperCase() + day.slice(1), time: d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) };
}

function withTags(text: string): ReactNode[] {
  return text.split(/((?:^|\s)#[\p{L}\p{N}_-]+)/u).map((part, i) =>
    /#[\p{L}\p{N}_-]+$/u.test(part) ? (
      <span key={i}>
        {part.startsWith(" ") || part.startsWith("\n") ? part[0] : ""}
        <span className="tag">{part.trim()}</span>
      </span>
    ) : (
      part
    ),
  );
}

export function NotesPane() {
  const s = useStore();
  const [text, setText] = useState("");
  const save = async () => {
    if (await s.addNote(text)) setText("");
  };
  let lastDay = "";
  return (
    <section className="pane">
      <div className="pane-head">
        <h2>{t("Notes ràpides")}</h2>
        <span className="kbd">⌘J</span>
      </div>
      <div className="capbox">
        <textarea
          rows={3}
          value={text}
          placeholder={t("Apunta una idea abans que se t'escapi…")}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void save();
            }
          }}
        />
        <div className="capfoot">
          <span>{t("Enter desa · Maj+Enter salta de línia")}</span>
          <button className="btn" onClick={save} disabled={!text.trim()}>
            {t("Desa")}
          </button>
        </div>
      </div>
      <div className="pane-body">
        {!s.notes.length && (
          <div className="empty">
            <b>{t("Cap nota pendent")}</b>
            {t("Prem ⌘J des de qualsevol lloc per apuntar una idea sense sortir del que fas.")}
          </div>
        )}
        {s.notes.map((n) => {
          const st = stamp(n);
          const head = st.day !== lastDay ? <div className="daylabel">{st.day}</div> : null;
          lastDay = st.day;
          return (
            <div key={n.path}>
              {head}
              <div className="note">
                <p>{withTags(parseDoc(n.content).body.trim())}</p>
                <div className="meta">
                  <span>{st.time}</span>
                  <span className="grow" />
                  <button className="na" title={t("Converteix en document")} aria-label={t("Converteix en document")} onClick={() => void s.convertNote(n)}>
                    <Icon name="out" />
                  </button>
                  <button className="na" title={t("Esborra")} aria-label={t("Esborra")} onClick={() => void s.deleteNote(n)}>
                    <Icon name="trash" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
