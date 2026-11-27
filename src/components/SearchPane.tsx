import { useEffect, useRef } from "react";
import { allFolders, folderColor, useStore } from "../store";
import { Icon } from "./Icon";

export function SearchPane() {
  const s = useStore();
  const q = s.search;
  const input = useRef<HTMLInputElement>(null);
  const folders = allFolders(s.tree);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  // Cerca mentre escrius, amb una petita pausa.
  useEffect(() => {
    const t = setTimeout(() => void s.runSearch(), 160);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.text, q.folder, q.mode, q.accents, q.cs]);

  const r = s.results;
  const scope = q.folder || "tota la biblioteca";
  return (
    <section className="pane">
      <div className="pane-head">
        <h2>Cerca a la carpeta</h2>
        <span className="kbd">⌘⇧F</span>
      </div>
      <div className="sform">
        <label className="field">
          <span>Carpeta</span>
          <select value={q.folder} onChange={(e) => s.setSearch({ folder: e.target.value })}>
            <option value="">Tota la biblioteca</option>
            {folders.map((f) => (
              <option key={f.path} value={f.path}>
                {" ".repeat(f.depth) + f.name}
              </option>
            ))}
          </select>
        </label>
        <div className="sinput">
          <Icon name="search" />
          <input
            ref={input}
            value={q.text}
            placeholder="Frase o paraules…"
            onChange={(e) => s.setSearch({ text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                const first = s.results?.docs[0];
                if (first) void s.openDoc(first.path, { occurrence: first.hits[0]?.occurrence ?? 0, text: q.text, mode: q.mode, accents: q.accents, cs: q.cs });
              }
            }}
          />
          {q.text && (
            <button className="hbtn" title="Esborra" aria-label="Esborra" onClick={() => s.setSearch({ text: "" })}>
              <Icon name="x" />
            </button>
          )}
        </div>
        <div className="seg">
          <button className={q.mode === "exact" ? "on" : ""} onClick={() => s.setSearch({ mode: "exact" })}>
            Frase exacta
          </button>
          <button className={q.mode === "any" ? "on" : ""} onClick={() => s.setSearch({ mode: "any" })}>
            Qualsevol paraula
          </button>
        </div>
        <div className="opts">
          <label>
            <input type="checkbox" checked={q.accents} onChange={(e) => s.setSearch({ accents: e.target.checked })} /> Ignora accents
          </label>
          <label>
            <input type="checkbox" checked={q.cs} onChange={(e) => s.setSearch({ cs: e.target.checked })} /> Distingeix majúscules
          </label>
        </div>
      </div>
      {r && (
        <div className="ssum">
          <b>{r.total}</b> {r.total === 1 ? "coincidència" : "coincidències"} a <b>{r.docs.length}</b> {r.docs.length === 1 ? "document" : "documents"} · {scope}
        </div>
      )}
      <div className="pane-body">
        {!q.text.trim() && (
          <div className="empty">
            <b>Cerca en una carpeta concreta</b>
            Tria la carpeta i escriu una frase. Veuràs cada aparició amb el seu context; un clic et porta al fragment.
          </div>
        )}
        {q.text.trim() && r && !r.docs.length && (
          <div className="empty">
            <b>Cap resultat a {scope}</b>
            Prova «Qualsevol paraula» o tria una carpeta més àmplia.
          </div>
        )}
        {r?.docs.map((d) => (
          <div className="rgroup" key={d.path}>
            <button className="rhead" onClick={() => void s.openDoc(d.path)}>
              <span className="dot" style={{ background: `var(${folderColor(d.path)})` }} />
              <span className="t">{d.title}</span>
              <span className="n">{d.total || "títol"}</span>
            </button>
            <div className="rpath">{d.folder || "Arrel"}</div>
            {d.hits.slice(0, 5).map((h) => (
              <button
                className="hit"
                key={h.occurrence}
                onClick={() => void s.openDoc(d.path, { occurrence: h.occurrence, text: q.text, mode: q.mode, accents: q.accents, cs: q.cs })}
              >
                {h.before}
                <mark>{h.matched}</mark>
                {h.after}
              </button>
            ))}
            {d.total > 5 && <div className="more">i {d.total - 5} més en aquest document</div>}
          </div>
        ))}
      </div>
    </section>
  );
}
