// Mode «Graf» del rail: a la barra lateral, els filtres i els documents més connectats;
// a la zona principal, el graf de tota la biblioteca.
import { useMemo } from "react";
import { graphData, type GraphFilter } from "../lib/links";
import { allFolders, folderColor, useStore } from "../store";
import { Graph } from "./Graph";
import { Icon } from "./Icon";
import { create } from "zustand";
import { locale, t } from "../i18n";

export const useGraphFilter = create<GraphFilter & { q: string; set: (p: Partial<GraphFilter & { q: string }>) => void }>((set) => ({
  ghosts: false,
  orphans: true,
  folder: "",
  tag: "",
  q: "",
  set: (p) => set(p),
}));

export function GraphPane() {
  const idx = useStore((s) => s.links);
  const tree = useStore((s) => s.tree);
  const f = useGraphFilter();
  const folders = useMemo(() => allFolders(tree), [tree]);
  const tags = useMemo(() => [...new Set((idx?.docs ?? []).flatMap((d) => d.tags))].sort((a, b) => a.localeCompare(b, locale())), [idx]);
  const data = useMemo(() => (idx ? graphData(idx, f) : { nodes: [], links: [] }), [idx, f]);
  const top = useMemo(() => [...data.nodes].filter((n) => !n.ghost).sort((a, b) => b.degree - a.degree).slice(0, 12), [data]);
  const orphans = idx ? idx.docs.filter((d) => !idx.outgoing(d.path).some((e) => e.to) && !idx.backlinks(d.path).length).length : 0;
  const open = (id: string) => {
    useStore.setState({ mode: "docs" });
    void useStore.getState().openDoc(id);
  };
  return (
    <section className="pane graphpane">
      <div className="pane-head">
        <h2>{t("Graf")}</h2>
      </div>
      <div className="gp-body">
        <label className="gp-field">
          {t("Ressalta")}
          <input type="search" value={f.q} placeholder={t("Busca un document al graf")} onChange={(e) => f.set({ q: e.target.value })} />
        </label>
        <label className="gp-field">
          {t("Carpeta")}
          <select value={f.folder} onChange={(e) => f.set({ folder: e.target.value })}>
            <option value="">{t("Tota la biblioteca")}</option>
            {folders.map((x) => (
              <option key={x.path} value={x.path}>
                {"  ".repeat(x.depth)}
                {x.name}
              </option>
            ))}
          </select>
        </label>
        {tags.length > 0 && (
          <label className="gp-field">
            {t("Etiqueta")}
            <select value={f.tag} onChange={(e) => f.set({ tag: e.target.value })}>
              <option value="">{t("Totes")}</option>
              {tags.map((tg) => (
                <option key={tg} value={tg}>
                  #{tg}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="chk">
          <input type="checkbox" checked={f.orphans} onChange={(e) => f.set({ orphans: e.target.checked })} /> {t("Documents sense enllaços ({n})", { n: orphans })}
        </label>
        <label className="chk">
          <input type="checkbox" checked={f.ghosts} onChange={(e) => f.set({ ghosts: e.target.checked })} /> {t("Enllaços a documents que encara no existeixen")}
        </label>
        <p className="gp-count">
          {t("{n} documents · {l} enllaços", { n: data.nodes.filter((n) => !n.ghost).length, l: data.links.length })}
        </p>
        {top.some((n) => n.degree > 0) && (
          <>
            <h3 className="psec">{t("Més connectats")}</h3>
            <ul className="gp-top">
              {top
                .filter((n) => n.degree > 0)
                .map((n) => (
                  <li key={n.id}>
                    <button type="button" onClick={() => open(n.id)} title={n.id}>
                      <span className="d" style={{ background: `var(${folderColor(n.id)})` }} />
                      <span className="t">{n.label}</span>
                      <span className="n">{n.degree}</span>
                    </button>
                  </li>
                ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}

/** El graf gran, a la zona principal. */
export function GraphView() {
  const idx = useStore((s) => s.links);
  const current = useStore((s) => s.current);
  const f = useGraphFilter();
  const data = useMemo(() => (idx ? graphData(idx, f) : { nodes: [], links: [] }), [idx, f]);
  return (
    <section className="graphview" aria-label={t("Graf de la biblioteca")}>
      <div className="topbar gv-top">
        <span className="gv-title">
          <Icon name="graph" /> {t("Graf de la biblioteca")}
        </span>
        <span className="gv-hint">{t("Arrossega per moure't · roda o pessic per apropar · clic per obrir")}</span>
        <button className="btn ghost" onClick={() => useStore.setState({ mode: "docs" })}>
          {t("Torna al document")}
        </button>
      </div>
      {idx ? (
        <Graph
          nodes={data.nodes}
          links={data.links}
          current={current}
          highlight={f.q}
          label={t("Graf de la biblioteca: {n} documents i {l} enllaços", { n: data.nodes.length, l: data.links.length })}
          onOpen={(id, ghost) => {
            if (ghost) {
              const n = data.nodes.find((x) => x.id === id);
              if (n) void useStore.getState().followLink(n.label);
              useStore.setState({ mode: "docs" });
              return;
            }
            useStore.setState({ mode: "docs" });
            void useStore.getState().openDoc(id);
          }}
        />
      ) : (
        <p className="graph-empty">{t("Llegint els enllaços de la biblioteca…")}</p>
      )}
    </section>
  );
}
