// Pestanya «Versions» del panell: l'historial del document, desar-ne una amb nom, comparar-ne una
// amb l'estat actual i restaurar-la. Les versions automàtiques les fa l'editor en desar (vegeu Editor.tsx).
import { diffWordsWithSpace } from "diff";
import { useEffect, useMemo, useState } from "react";
import { api, errMsg, type VersionInfo } from "../lib/api";
import { parseDoc } from "../lib/doc";
import { locale, t } from "../i18n";
import { useStore } from "../store";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";

export type VersionsCtx = {
  path: string | null;
  /** El document tal com és ara (el que s'escriuria al disc). */
  current: () => string;
  /** Substitueix el document per aquest contingut (abans se'n desa l'estat actual com a versió). */
  restore: (content: string) => Promise<void>;
  /** Canvia cada vegada que l'editor desa una versió automàtica. */
  seq: number;
};

/** Hora local en el format que demana el backend: `AAAA-MM-DDTHH:MM:SS`. */
export function localStamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

const dayKey = (ts: string) => ts.slice(0, 10);
function dayLabel(ts: string) {
  const d = new Date(`${ts.slice(0, 10)}T12:00`);
  const today = new Date();
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  if (dayKey(ts) === localStamp(today).slice(0, 10)) return t("Avui");
  if (dayKey(ts) === localStamp(y).slice(0, 10)) return t("Ahir");
  return d.toLocaleDateString(locale(), { day: "numeric", month: "long", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}
const timeOf = (ts: string) => ts.slice(11, 16);

export function VersionsTab({ ctx }: { ctx: VersionsCtx }) {
  const showToast = useStore((s) => s.showToast);
  const [list, setList] = useState<VersionInfo[] | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [open, setOpen] = useState<VersionInfo | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!ctx.path) return;
    let alive = true;
    void api
      .listVersions(ctx.path)
      .then((l) => alive && setList(l))
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, [ctx.path, ctx.seq, reload]);

  const saveNamed = async () => {
    if (!ctx.path || naming == null) return;
    const name = naming.trim() || t("Versió desada");
    try {
      await api.saveVersion(ctx.path, ctx.current(), name, localStamp());
      setNaming(null);
      setReload((r) => r + 1);
      showToast(t("Versió desada: «{name}»", { name }));
    } catch (e) {
      showToast(t("No s'ha pogut desar la versió: {err}", { err: errMsg(e) }), undefined, undefined, true);
    }
  };

  if (!ctx.path) return <p className="hint">{t("Obre un document per veure'n les versions.")}</p>;

  const groups: [string, VersionInfo[]][] = [];
  for (const v of list ?? []) {
    const k = dayKey(v.ts);
    const g = groups.find((x) => x[0] === k);
    if (g) g[1].push(v);
    else groups.push([k, [v]]);
  }

  return (
    <div className="vtab">
      {naming == null ? (
        <button className="btn ghost vsave" onClick={() => setNaming("")}>
          <Icon name="plus" /> {t("Desa una versió amb nom")}
        </button>
      ) : (
        <form
          className="vname"
          onSubmit={(e) => {
            e.preventDefault();
            void saveNamed();
          }}
        >
          <input autoFocus value={naming} onChange={(e) => setNaming(e.target.value)} placeholder={t("Per exemple: «Enviada a revisió»")} aria-label={t("Nom de la versió")} onKeyDown={(e) => e.key === "Escape" && setNaming(null)} />
          <button className="btn" type="submit">
            {t("Desa")}
          </button>
        </form>
      )}
      <p className="hint">{t("Quire Notes en desa una sola mentre escrius (en obrir el document i cada deu minuts). Les que tenen nom no s'esborren mai soles.")}</p>
      {list == null ? (
        <p className="hint">{t("Carregant…")}</p>
      ) : !list.length ? (
        <p className="vempty">{t("Encara no hi ha cap versió d'aquest document. La primera es farà quan hi facis un canvi.")}</p>
      ) : (
        groups.map(([k, vs]) => (
          <div key={k} className="vgroup">
            <span className="plabel">{dayLabel(vs[0].ts)}</span>
            {vs.map((v) => (
              <button key={v.id} className={`vrow ${v.auto ? "" : "named"}`} onClick={() => setOpen(v)}>
                <span className="vtime">{timeOf(v.ts)}</span>
                <span className="vlabel">{v.auto ? t("Desat automàtic") : v.name}</span>
                <Icon name="chev" />
              </button>
            ))}
          </div>
        ))
      )}
      {open && (
        <VersionDialog
          path={ctx.path}
          v={open}
          current={ctx.current}
          onClose={() => setOpen(null)}
          onDeleted={() => {
            setOpen(null);
            setReload((r) => r + 1);
          }}
          onRestore={async (content) => {
            setOpen(null);
            await ctx.restore(content);
            setReload((r) => r + 1);
          }}
        />
      )}
    </div>
  );
}

function VersionDialog({ path, v, current, onClose, onDeleted, onRestore }: { path: string; v: VersionInfo; current: () => string; onClose: () => void; onDeleted: () => void; onRestore: (c: string) => Promise<void> }) {
  const showToast = useStore((s) => s.showToast);
  const [content, setContent] = useState<string | null>(null);
  const [mode, setMode] = useState<"diff" | "text">("diff");
  const now = useMemo(() => current(), [current]);
  useEffect(() => {
    void api
      .readVersion(path, v.id)
      .then(setContent)
      .catch((e) => {
        showToast(t("No s'ha pogut llegir la versió: {err}", { err: errMsg(e) }), undefined, undefined, true);
        onClose();
      });
  }, [path, v.id, showToast, onClose]);

  const parts = useMemo(() => {
    if (content == null) return null;
    const a = parseDoc(content);
    const b = parseDoc(now);
    const head = (f: typeof a.front) => (f.title ? `# ${f.title}\n\n` : "");
    return diffWordsWithSpace(head(a.front) + a.body, head(b.front) + b.body);
  }, [content, now]);
  const same = parts != null && parts.every((p) => !p.added && !p.removed);
  const label = `${dayLabel(v.ts)}, ${timeOf(v.ts)}`;

  return (
    <Dialog className="modal verdlg" labelledBy="verTitle" onClose={onClose}>
      <button className="xbtn" title={t("Tanca")} aria-label={t("Tanca")} onClick={onClose}>
        <Icon name="x" />
      </button>
      <h2 id="verTitle">{v.auto ? t("Desat automàtic") : v.name}</h2>
      <p className="muted">{label}</p>
      <div className="seg sm vmode" role="tablist" aria-label={t("Com la vols veure")}>
        <button role="tab" aria-selected={mode === "diff"} className={mode === "diff" ? "on" : ""} onClick={() => setMode("diff")}>
          {t("Canvis fins ara")}
        </button>
        <button role="tab" aria-selected={mode === "text"} className={mode === "text" ? "on" : ""} onClick={() => setMode("text")}>
          {t("Text d'aquesta versió")}
        </button>
      </div>
      {mode === "diff" && <p className="hint vlegend">{t("En verd, el que s'ha afegit després d'aquesta versió; en vermell ratllat, el que s'ha tret.")}</p>}
      <div className="vview" tabIndex={0} aria-label={mode === "diff" ? t("Canvis") : t("Text de la versió")}>
        {content == null || parts == null ? (
          <span className="hint">{t("Carregant…")}</span>
        ) : mode === "text" ? (
          parseDoc(content).body
        ) : same ? (
          <span className="hint">{t("Aquesta versió és igual que el document actual.")}</span>
        ) : (
          parts.map((p, i) => (p.added ? <ins key={i}>{p.value}</ins> : p.removed ? <del key={i}>{p.value}</del> : <span key={i}>{p.value}</span>))
        )}
      </div>
      <div className="mfoot">
        <button
          className="btn ghost danger"
          onClick={async () => {
            try {
              await api.deleteVersion(path, v.id);
              onDeleted();
            } catch (e) {
              showToast(t("No s'ha pogut eliminar: {err}", { err: errMsg(e) }), undefined, undefined, true);
            }
          }}
        >
          {t("Elimina la versió")}
        </button>
        <div className="mfoot-r">
          <button className="btn ghost" onClick={onClose}>
            {t("Tanca")}
          </button>
          <button className="btn" disabled={content == null || same} onClick={() => content != null && void onRestore(content)}>
            {t("Restaura aquesta versió")}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
