// Tipografies de Google Fonts: busca-les i importa-les a la biblioteca (es baixen una vegada i després
// funcionen sense connexió, també al PDF). Les importades es poden treure.
import { useEffect, useMemo, useState } from "react";
import { customFonts, googleFonts, installGoogleFont, removeCustomFont, useFonts, type GFont } from "../lib/fonts";
import { errMsg } from "../lib/api";
import { fold } from "../lib/doc";
import { useStore } from "../store";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { t } from "../i18n";

const CATS: [string, string][] = [
  ["", "Totes"],
  ["Serif", "Amb serifa"],
  ["Sans Serif", "Sense serifa"],
  ["Display", "Per a títols"],
  ["Handwriting", "Manuscrites"],
  ["Monospace", "Monoespaiades"],
];

export function FontsDialog({ onClose }: { onClose: () => void }) {
  useFonts();
  const [all, setAll] = useState<GFont[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const mine = customFonts();
  const have = new Set(mine.map((f) => f.name));

  useEffect(() => {
    googleFonts().then(setAll, (e) => setErr(errMsg(e)));
  }, []);

  const shown = useMemo(() => {
    const f = fold(q.trim(), true, false);
    return (all ?? []).filter((g) => (!cat || g.category === cat) && (!f || fold(g.family, true, false).includes(f))).slice(0, 80);
  }, [all, q, cat]);

  const install = async (family: string) => {
    setBusy(family);
    setErr(null);
    try {
      await installGoogleFont(family);
      useStore.getState().showToast(t("«{f}» importada: ja la pots triar al panell de pàgina", { f: family }));
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog className="modal fonts-dlg" labelledBy="fontsTitle" onClose={onClose}>
      <button className="xbtn" title={t("Tanca")} aria-label={t("Tanca")} onClick={onClose}>
        <Icon name="x" />
      </button>
      <h2 id="fontsTitle">{t("Tipografies de Google Fonts")}</h2>
      <p className="muted">{t("Les que importis es desen dins de la biblioteca: funcionen sense connexió, surten al PDF i viatgen amb els documents.")}</p>
      {mine.length > 0 && (
        <div className="fonts-mine">
          {mine.map((f) => (
            <div key={f.name} className="fonts-row mine">
              <span className="fonts-prev" style={{ fontFamily: f.stack }}>
                {f.name} · {t("Aa Bb Cc · El veloç murcià sopava amb whisky")}
              </span>
              <button className="btn ghost danger" onClick={() => void removeCustomFont(f.name)}>
                {t("Treu")}
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="fonts-tools">
        <input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Cerca una tipografia (p. ex. Lato, Raleway)")} aria-label={t("Cerca una tipografia")} />
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label={t("Tipus")}>
          {CATS.map(([v, l]) => (
            <option key={v} value={v}>
              {t(l)}
            </option>
          ))}
        </select>
      </div>
      {err && (
        <p className="aiimg-err" role="alert">
          {err}
        </p>
      )}
      {!all && !err && <p className="hint">{t("Carregant la llista de Google Fonts…")}</p>}
      <div className="fonts-list">
        {shown.map((g) => (
          <div key={g.family} className="fonts-row">
            <span>
              <b>{g.family}</b> <span className="hint">{t(CATS.find(([v]) => v === g.category)?.[1] ?? g.category)}</span>
            </span>
            <button className="btn ghost" disabled={have.has(g.family) || busy != null} onClick={() => void install(g.family)}>
              {have.has(g.family) ? t("Importada") : busy === g.family ? t("Baixant…") : t("Importa")}
            </button>
          </div>
        ))}
        {all && !shown.length && <p className="hint">{t("Cap tipografia coincideix amb la cerca.")}</p>}
      </div>
    </Dialog>
  );
}
