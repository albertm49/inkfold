// Cercador d'articles (OpenAlex) dins del diàleg de citació: afegeix l'article a les fonts del document d'un clic
// i, si és d'accés obert, en baixa el PDF a la carpeta «Articles» de la biblioteca.
import { openUrl } from "@tauri-apps/plugin-opener";
import { useRef, useState } from "react";
import { t, locale } from "../i18n";
import { readRefs, refKey } from "../lib/cite";
import { downloadPaper, openAlexKey, searchPapers, setOpenAlexKey, type Paper, type PaperQuery } from "../lib/papers";
import { useStore } from "../store";
import { Icon } from "./Icon";

type State = { items: Paper[]; total: number; busy: boolean; err: string; page: number };

export function PaperSearch({ have, onAdd }: { have: Set<string>; onAdd: (csl: Record<string, unknown>) => void }) {
  const [q, setQ] = useState("");
  const [oa, setOa] = useState(false);
  const [from, setFrom] = useState("");
  const [sort, setSort] = useState<PaperQuery["sort"]>("");
  const [st, setSt] = useState<State | null>(null);
  const [pdf, setPdf] = useState<Record<string, "busy" | string>>({});
  const [keyOpen, setKeyOpen] = useState(false);
  const [key, setKey] = useState(openAlexKey);
  const seq = useRef(0);

  const run = async (page = 1) => {
    if (!q.trim()) return;
    const my = ++seq.current;
    setSt((s) => ({ items: page > 1 && s ? s.items : [], total: s?.total ?? 0, busy: true, err: "", page }));
    try {
      const y = parseInt(from, 10);
      const r = await searchPapers({ q, page, oa, from: y > 999 ? y : undefined, sort });
      if (my !== seq.current) return;
      setSt((s) => ({ items: page > 1 && s ? [...s.items, ...r.items] : r.items, total: r.total, busy: false, err: "", page }));
    } catch (e) {
      if (my !== seq.current) return;
      const msg = e instanceof Error ? e.message : String(e);
      setSt((s) => ({ items: s?.items ?? [], total: s?.total ?? 0, busy: false, err: msg, page }));
      if (/OpenAlex/.test(msg)) setKeyOpen(true);
    }
  };

  const getPdf = async (p: Paper) => {
    setPdf((m) => ({ ...m, [p.id]: "busy" }));
    try {
      const path = await downloadPaper(p);
      setPdf((m) => ({ ...m, [p.id]: path }));
      const s = useStore.getState();
      await s.refreshTree();
      s.showToast(t("PDF desat a {path}", { path }), t("Obre"), () => useStore.getState().openPdf(path));
    } catch (e) {
      setPdf((m) => {
        const n = { ...m };
        delete n[p.id];
        return n;
      });
      useStore.getState().showToast(e instanceof Error ? e.message : String(e), p.landing ? t("Obre la pàgina") : undefined, p.landing ? () => void openUrl(p.landing!) : undefined, true);
    }
  };

  const nf = new Intl.NumberFormat(locale());

  return (
    <div className="papers">
      <div className="papers-q">
        <input
          type="search"
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void run(1)}
          placeholder={t("Tema, títol, autor o DOI (en anglès en trobaràs més)")}
          aria-label={t("Cerca articles")}
        />
        <button className="btn" disabled={!q.trim() || st?.busy} onClick={() => void run(1)}>
          <Icon name="search" /> {t("Cerca")}
        </button>
      </div>
      <div className="papers-f">
        <label className="chk">
          <input type="checkbox" checked={oa} onChange={(e) => setOa(e.target.checked)} /> {t("Només amb PDF obert")}
        </label>
        <label>
          {t("Des de l'any")}
          <input className="papers-year" inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="2015" />
        </label>
        <label>
          {t("Ordena per")}
          <select value={sort} onChange={(e) => setSort(e.target.value as PaperQuery["sort"])}>
            <option value="">{t("Rellevància")}</option>
            <option value="cited">{t("Més citats")}</option>
            <option value="recent">{t("Més recents")}</option>
          </select>
        </label>
      </div>
      {st?.err && (
        <p className="cite-import-msg err" role="alert">
          {st.err}
        </p>
      )}
      {st && !st.busy && !st.err && !st.items.length && <p className="hint">{t("Cap article coincideix amb la cerca. Prova amb altres paraules o en anglès.")}</p>}
      {st && st.items.length > 0 && (
        <p className="papers-n" role="status">
          {t("{n} resultats", { n: nf.format(st.total) })}
        </p>
      )}
      <div className="papers-list" aria-busy={st?.busy}>
        {st?.items.map((p) => {
          const ref = readRefs([{ ...p.csl, id: "x" }])[0];
          const added = !!ref && have.has(refKey(ref));
          const got = pdf[p.id];
          return (
            <div key={p.id} className="paper">
              <div className="paper-main">
                <b className="paper-t">{p.title}</b>
                <span className="paper-m">
                  {p.authors.slice(0, 3).join(", ")}
                  {p.authors.length > 3 ? " et al." : ""}
                  {p.year ? ` · ${p.year}` : ""}
                  {p.venue ? ` · ${p.venue}` : ""}
                </span>
                <span className="paper-b">
                  {p.cited > 0 && <span title={t("Vegades que l'han citat")}>{t("{n} cites", { n: nf.format(p.cited) })}</span>}
                  {p.oa && <span className="oa">{t("Accés obert")}</span>}
                  {p.doi && (
                    <button type="button" className="linkbtn" onClick={() => void openUrl(`https://doi.org/${p.doi}`)}>
                      DOI
                    </button>
                  )}
                </span>
              </div>
              <div className="paper-acts">
                <button className="btn ghost" disabled={added} onClick={() => onAdd(p.csl)}>
                  {added ? (
                    <>
                      <Icon name="check" /> {t("Afegit")}
                    </>
                  ) : (
                    <>
                      <Icon name="plus" /> {t("Afegeix")}
                    </>
                  )}
                </button>
                {p.pdf && (
                  <button
                    className="btn ghost"
                    disabled={got === "busy"}
                    title={got && got !== "busy" ? got : t("Baixa el PDF a la carpeta Articles de la biblioteca")}
                    onClick={() => (got && got !== "busy" ? useStore.getState().openPdf(got) : void getPdf(p))}
                  >
                    <Icon name="pdf" /> {got === "busy" ? t("Baixant…") : got ? t("Obre el PDF") : t("Baixa el PDF")}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {st && st.items.length > 0 && st.items.length < st.total && (
        <button className="btn ghost papers-more" disabled={st.busy} onClick={() => void run(st.page + 1)}>
          {st.busy ? t("Buscant…") : t("Més resultats")}
        </button>
      )}
      {st?.busy && !st.items.length && <p className="hint">{t("Buscant…")}</p>}
      <div className="papers-foot">
        <span>
          {t("Dades d'")}
          <button type="button" className="linkbtn" onClick={() => void openUrl("https://openalex.org")}>
            OpenAlex
          </button>
          {t(", un catàleg obert de publicacions científiques.")}
        </span>
        <button type="button" className="linkbtn" aria-expanded={keyOpen} onClick={() => setKeyOpen(!keyOpen)}>
          {key ? t("Clau d'OpenAlex desada") : t("Clau d'OpenAlex (opcional)")}
        </button>
      </div>
      {keyOpen && (
        <div className="papers-key">
          <p className="hint">
            {t("Sense clau, les cerques gratuïtes de cada dia es comparteixen amb tota la xarxa (n'hi ha prou per a un ús normal). Amb una clau gratuïta en tens per a tu sol.")}{" "}
            <button type="button" className="linkbtn" onClick={() => void openUrl("https://openalex.org/settings/api")}>
              {t("Aconsegueix-ne una")}
            </button>
          </p>
          <span className="cite-import-row">
            <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={t("Enganxa la clau")} aria-label={t("Clau d'OpenAlex")} autoComplete="off" spellCheck={false} />
            <button
              className="btn"
              onClick={() => {
                setOpenAlexKey(key);
                setKeyOpen(false);
              }}
            >
              {key.trim() ? t("Desa") : t("Treu-la")}
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
