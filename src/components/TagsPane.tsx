// Mode «Etiquetes» de la barra lateral: totes les etiquetes de la biblioteca (les de `tags:` i les `#escrites`
// al text), amb quants documents en fan servir cadascuna. En triar-ne una, surten els documents; i es pot
// canviar el nom de l'etiqueta o treure-la de tots alhora.
import { useMemo, useState } from "react";
import { retagLibrary, tagList, validTag } from "../lib/tags";
import { errMsg } from "../lib/api";
import { fold } from "../lib/doc";
import { useStore } from "../store";
import { Icon } from "./Icon";
import { t } from "../i18n";

export function TagsPane() {
  const idx = useStore((s) => s.links);
  const sel = useStore((s) => s.tagSel);
  const current = useStore((s) => s.current);
  const [q, setQ] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tags = useMemo(() => tagList(idx), [idx]);
  const shown = useMemo(() => {
    const f = fold(q.trim().replace(/^#/, ""), true, false);
    return f ? tags.filter((x) => fold(x.name, true, false).includes(f)) : tags;
  }, [tags, q]);
  const active = sel ? tags.find((x) => x.name.toLowerCase() === sel.toLowerCase()) : null;
  const pick = (name: string | null) => useStore.setState({ tagSel: name });

  const apply = async (old: string, neu: string | null) => {
    if (!active) return;
    const st = useStore.getState();
    setBusy(true);
    try {
      await st.flush();
      const n = await retagLibrary(active.docs, old, neu);
      const touched = active.docs.some((d) => d.path === current);
      useStore.setState({ tagSel: neu, ...(touched ? { reloadSeq: useStore.getState().reloadSeq + 1 } : null) });
      st.refreshLinks(true);
      st.showToast(neu == null ? t("#{tag} tret de {n} documents", { tag: old, n }) : t("#{old} ara és #{neu} a {n} documents", { old, neu, n }));
    } catch (e) {
      st.showToast(t("No s'ha pogut canviar l'etiqueta: {e}", { e: errMsg(e) }), undefined, undefined, true);
    } finally {
      setBusy(false);
      setRenaming(null);
    }
  };

  return (
    <section className="pane tagspane">
      <div className="pane-head">
        <h2>{t("Etiquetes")}</h2>
      </div>
      {active ? (
        <div className="tg-body">
          <button className="tg-back" onClick={() => pick(null)}>
            <Icon name="chev" className="flip" /> {t("Totes les etiquetes")}
          </button>
          {renaming != null ? (
            <form
              className="tg-rename"
              onSubmit={(e) => {
                e.preventDefault();
                const v = renaming.trim().replace(/^#/, "");
                if (validTag(v) && v !== active.name) void apply(active.name, v);
              }}
            >
              <span>#</span>
              <input autoFocus value={renaming} onChange={(e) => setRenaming(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setRenaming(null)} aria-label={t("Nom nou de l'etiqueta")} aria-invalid={!validTag(renaming.trim().replace(/^#/, ""))} />
              <button className="btn" type="submit" disabled={busy || !validTag(renaming.trim().replace(/^#/, ""))}>
                {t("Canvia")}
              </button>
            </form>
          ) : (
            <div className="tg-title">
              <h3>#{active.name}</h3>
              <button className="hbtn" title={t("Canvia el nom a tots els documents")} aria-label={t("Canvia el nom de l'etiqueta")} onClick={() => setRenaming(active.name)}>
                <Icon name="pencil" />
              </button>
              <button
                className="hbtn"
                title={t("Treu l'etiqueta de tots els documents")}
                aria-label={t("Treu l'etiqueta de tots els documents")}
                disabled={busy}
                onClick={() => {
                  if (confirm(t("Vols treure #{tag} de {n} documents? Al text, la paraula es queda sense el #.", { tag: active.name, n: active.docs.length }))) void apply(active.name, null);
                }}
              >
                <Icon name="trash" />
              </button>
            </div>
          )}
          <p className="hint">{active.docs.length === 1 ? t("1 document") : t("{n} documents", { n: active.docs.length })}</p>
          <div className="tg-docs">
            {active.docs.map((d) => (
              <button key={d.path} className={`tg-doc ${d.path === current ? "on" : ""}`} onClick={() => void useStore.getState().openDoc(d.path)}>
                <Icon name="file" />
                <span>
                  <b>{d.title}</b>
                  {d.folder && <small>{d.folder}</small>}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="tg-body">
          <input className="tg-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Cerca una etiqueta")} aria-label={t("Cerca una etiqueta")} />
          {!tags.length && <p className="hint">{t("Encara no hi ha etiquetes. Escriu #paraula en qualsevol document, o afegeix-ne a les propietats.")}</p>}
          <div className="tg-list">
            {shown.map((x) => (
              <button key={x.name} className="tg-row" onClick={() => pick(x.name)}>
                <span className="tg-name">#{x.name}</span>
                <span className="count">{x.docs.length}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
