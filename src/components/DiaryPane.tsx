// Mode «Diari» de la barra lateral: un calendari del mes amb els dies que tenen nota, i la nota d'avui a un clic.
import { useMemo, useState } from "react";
import { dayTitle, diaryEntries, ensureDay, isoDay, monthGrid } from "../lib/diary";
import { errMsg } from "../lib/api";
import { useStore } from "../store";
import { Icon } from "./Icon";
import { locale, t } from "../i18n";

export async function openDiaryDay(iso: string) {
  const st = useStore.getState();
  try {
    const { path, created } = await ensureDay(iso, st.links);
    if (created) {
      await st.refreshTree();
      st.refreshLinks(true);
    }
    await st.openDoc(path);
  } catch (e) {
    st.showToast(t("No s'ha pogut obrir la nota del dia: {e}", { e: errMsg(e) }), undefined, undefined, true);
  }
}

export function DiaryPane() {
  const idx = useStore((s) => s.links);
  const current = useStore((s) => s.current);
  const today = isoDay(new Date());
  const [ym, setYm] = useState(() => ({ y: new Date().getFullYear(), m: new Date().getMonth() }));
  const entries = useMemo(() => diaryEntries(idx), [idx]);
  const grid = monthGrid(ym.y, ym.m);
  const monthName = new Date(ym.y, ym.m, 1).toLocaleDateString(locale(), { month: "long", year: "numeric" });
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: "narrow" }));
  const recent = [...entries.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 12);
  const shift = (d: number) => setYm(({ y, m }) => ({ y: m + d < 0 ? y - 1 : m + d > 11 ? y + 1 : y, m: (m + d + 12) % 12 }));
  const currentDay = [...entries.entries()].find(([, p]) => p === current)?.[0];

  return (
    <section className="pane diarypane">
      <div className="pane-head">
        <h2>{t("Diari")}</h2>
      </div>
      <div className="dy-body">
        <button className="btn dy-today" onClick={() => void openDiaryDay(today)}>
          <Icon name="calendar" /> {entries.has(today) ? t("Nota d'avui") : t("Comença la nota d'avui")}
        </button>
        <div className="dy-cal" role="grid" aria-label={monthName}>
          <div className="dy-head">
            <button className="hbtn" aria-label={t("Mes anterior")} onClick={() => shift(-1)}>
              <Icon name="chev" className="flip" />
            </button>
            <b>{monthName.charAt(0).toUpperCase() + monthName.slice(1)}</b>
            <button className="hbtn" aria-label={t("Mes següent")} onClick={() => shift(1)}>
              <Icon name="chev" />
            </button>
          </div>
          <div className="dy-week" role="row">
            {weekdays.map((w, i) => (
              <span key={i} role="columnheader">
                {w}
              </span>
            ))}
          </div>
          {grid.map((week, i) => (
            <div key={i} className="dy-week" role="row">
              {week.map((iso, j) =>
                iso ? (
                  <button
                    key={j}
                    role="gridcell"
                    className={`dy-day ${entries.has(iso) ? "has" : ""} ${iso === today ? "today" : ""} ${iso === currentDay ? "on" : ""}`}
                    title={entries.has(iso) ? dayTitle(iso) : t("{d}: crea'n la nota", { d: dayTitle(iso) })}
                    aria-label={dayTitle(iso) + (entries.has(iso) ? ` · ${t("té nota")}` : "")}
                    onClick={() => void openDiaryDay(iso)}
                  >
                    {Number(iso.slice(8))}
                  </button>
                ) : (
                  <span key={j} />
                ),
              )}
            </div>
          ))}
        </div>
        {recent.length > 0 && (
          <>
            <div className="dy-sec">{t("Últimes notes")}</div>
            <div className="dy-list">
              {recent.map(([iso, path]) => (
                <button key={iso} className={`tg-doc ${path === current ? "on" : ""}`} onClick={() => void useStore.getState().openDoc(path)}>
                  <Icon name="calendar" />
                  <span>
                    <b>{dayTitle(iso)}</b>
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
