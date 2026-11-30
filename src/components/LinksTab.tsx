// Pestanya «Connexions» del panell: el graf local del document, els documents que l'enllacen
// (backlinks, amb la frase on ho fan), els que enllaça ell i les mencions del seu títol que encara
// no són enllaços.
import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { cleanContext, foldName, graphData, linkName } from "../lib/links";
import { t } from "../i18n";
import { useStore } from "../store";
import { Graph } from "./Graph";

export function LinksTab() {
  const idx = useStore((s) => s.links);
  const current = useStore((s) => s.current);
  const [depth, setDepth] = useState(1);
  const [mentions, setMentions] = useState<{ path: string; title: string; text: string }[] | null>(null);

  const doc = current && idx ? idx.byPath.get(current) : undefined;
  const back = useMemo(() => (idx && current ? idx.backlinks(current) : []), [idx, current]);
  const out = useMemo(() => (idx && current ? idx.outgoing(current) : []), [idx, current]);
  const local = useMemo(() => (idx && current ? graphData(idx, { ghosts: true, orphans: true, folder: "", tag: "", center: current, depth }) : null), [idx, current, depth]);

  // Mencions sense enllaç: documents on surt el títol (o el nom) però que no l'enllacen.
  useEffect(() => {
    setMentions(null);
    if (!doc || !idx) return;
    let alive = true;
    const linking = new Set(back.map((e) => e.from));
    const names = [...new Set([doc.title, doc.name, ...doc.aliases].filter((n) => n.trim().length >= 3))];
    void Promise.all(names.map((text) => api.search({ folder: "", text, mode: "exact", ignoreAccents: true, caseSensitive: false }).catch(() => null))).then((rs) => {
      if (!alive) return;
      const seen = new Map<string, { path: string; title: string; text: string }>();
      for (const r of rs)
        for (const d of r?.docs ?? []) {
          if (d.path === doc.path || linking.has(d.path) || seen.has(d.path) || !idx.byPath.has(d.path)) continue;
          const h = d.hits[0];
          seen.set(d.path, { path: d.path, title: idx.byPath.get(d.path)!.title, text: h ? `${h.before}${h.matched}${h.after}` : "" });
        }
      setMentions([...seen.values()].slice(0, 20));
    });
    return () => {
      alive = false;
    };
  }, [doc, idx, back]);

  if (!current) return <p className="hint">{t("Obre un document per veure'n les connexions.")}</p>;
  if (!idx) return <p className="hint">{t("Llegint els enllaços de la biblioteca…")}</p>;

  const open = (p: string) => void useStore.getState().openDoc(p);
  const groups = new Map<string, typeof back>();
  for (const e of back) groups.set(e.from, [...(groups.get(e.from) ?? []), e]);
  const outUniq = [...new Map(out.map((e) => [e.to ?? "?" + foldName(e.target), e])).values()];

  return (
    <div className="linkstab">
      <div className="lt-graph">
        {local && (
          <Graph
            compact
            nodes={local.nodes}
            links={local.links}
            current={current}
            label={t("Graf local de «{title}»", { title: doc?.title ?? "" })}
            onOpen={(id, ghost) => {
              if (id === current) return;
              if (ghost) {
                const n = local.nodes.find((x) => x.id === id);
                if (n) void useStore.getState().followLink(n.label);
              } else open(id);
            }}
          />
        )}
        <div className="seg sm lt-depth" role="group" aria-label={t("Distància al graf local")}>
          {[1, 2].map((d) => (
            <button key={d} type="button" className={depth === d ? "on" : ""} aria-pressed={depth === d} onClick={() => setDepth(d)}>
              {d === 1 ? t("Veïns") : t("Veïns dels veïns")}
            </button>
          ))}
        </div>
      </div>

      <h3 className="psec">
        {t("L'enllacen")} <span className="cnt">{groups.size}</span>
      </h3>
      {!groups.size ? (
        <p className="hint">{t("Cap document no enllaça aquest encara.")}</p>
      ) : (
        <ul className="lt-list">
          {[...groups].map(([from, es]) => (
            <li key={from}>
              <button type="button" className="lt-doc" onClick={() => open(from)}>
                {idx.byPath.get(from)?.title ?? from}
                <small>{from.includes("/") ? from.slice(0, from.lastIndexOf("/")) : t("Arrel")}</small>
              </button>
              {es.slice(0, 3).map((e, i) => (
                <p key={i} className="lt-ctx">
                  {cleanContext(e.link.context) || "—"}
                </p>
              ))}
            </li>
          ))}
        </ul>
      )}

      <h3 className="psec">
        {t("Enllaça")} <span className="cnt">{outUniq.length}</span>
      </h3>
      {!outUniq.length ? (
        <p className="hint">{t("Aquest document encara no enllaça cap altre. Escriu [[ per fer-ho.")}</p>
      ) : (
        <ul className="lt-list compact">
          {outUniq.map((e) => (
            <li key={e.to ?? e.target}>
              <button type="button" className={`lt-doc ${e.to ? "" : "missing"}`} onClick={() => (e.to ? open(e.to) : void useStore.getState().followLink(e.target))} title={e.to ? undefined : t("Encara no existeix: fes-hi clic per crear-lo")}>
                {e.to ? idx.byPath.get(e.to)?.title : linkName(e.target)}
                {!e.to && <small>{t("Encara no existeix")}</small>}
              </button>
            </li>
          ))}
        </ul>
      )}

      <h3 className="psec">
        {t("Mencions sense enllaç")} {mentions && <span className="cnt">{mentions.length}</span>}
      </h3>
      {mentions == null ? (
        <p className="hint">{t("Buscant…")}</p>
      ) : !mentions.length ? (
        <p className="hint">{t("Cap altre document no esmenta «{title}» sense enllaçar-lo.", { title: doc?.title ?? "" })}</p>
      ) : (
        <ul className="lt-list">
          {mentions.map((m) => (
            <li key={m.path}>
              <button type="button" className="lt-doc" onClick={() => open(m.path)}>
                {m.title}
              </button>
              {m.text && <p className="lt-ctx">{cleanContext(m.text)}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
