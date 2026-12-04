// Diàleg de citació: tria una o més fonts del document (amb la pàgina, si cal) o n'afegeix una de nova.
// Les fonts es desen al frontmatter del document (`references:`), en format CSL. Les fonts dels altres documents
// de la biblioteca també surten (a part): triar-ne una la copia a aquest document.
import { useMemo, useRef, useState } from "react";
import { authorsShort, bibEntry, fetchDoi, fromCslJson, zoteroSearch, newRefId, parseBibtex, readRefs, refKey, REF_TYPES, toCsl, type CiteItem, type LibraryRef, type Name, type Ref, type RefType } from "../lib/cite";
import { fold } from "../lib/doc";
import { t } from "../i18n";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { PaperSearch } from "./PaperSearch";
import { useStore } from "../store";

type Draft = { type: RefType; authors: string; year: string; title: string; container: string; publisher: string; place: string; volume: string; issue: string; page: string; doi: string; url: string };

const emptyDraft: Draft = { type: "book", authors: "", year: "", title: "", container: "", publisher: "", place: "", volume: "", issue: "", page: "", doi: "", url: "" };

const nameLine = (n: Name) => (n.literal ? n.literal : n.given ? `${n.family}, ${n.given}` : n.family ?? "");

function draftOf(r: Ref): Draft {
  return {
    type: r.type,
    authors: r.author.map(nameLine).join("\n"),
    year: r.year ? String(r.year) : "",
    title: r.title,
    container: r.container ?? "",
    publisher: r.publisher ?? "",
    place: r.place ?? "",
    volume: r.volume ?? "",
    issue: r.issue ?? "",
    page: r.page ?? "",
    doi: r.doi ?? "",
    url: r.url ?? "",
  };
}

/** Una línia per autor: «Cognom, Nom». Sense coma es pren tal qual (una institució, per exemple). */
const parseAuthors = (t: string): Name[] =>
  t
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      if (!l.includes(",")) return { literal: l };
      const [family, ...rest] = l.split(",");
      const given = rest.join(",").trim();
      return given ? { family: family.trim(), given } : { family: family.trim() };
    });

function refOf(d: Draft, id: string, raw?: Record<string, unknown>): Ref {
  const y = parseInt(d.year, 10);
  const tr = (v: string) => v.trim() || undefined;
  return {
    id,
    type: d.type,
    author: parseAuthors(d.authors),
    year: y > 0 && y < 3000 ? y : undefined,
    title: d.title.trim(),
    container: tr(d.container),
    publisher: tr(d.publisher),
    place: tr(d.place),
    volume: tr(d.volume),
    issue: tr(d.issue),
    page: tr(d.page),
    doi: tr(d.doi)?.replace(/^https?:\/\/(dx\.)?doi\.org\//i, ""),
    url: tr(d.url),
    raw: raw ?? {},
  };
}

/** Quins camps té sentit demanar per a cada tipus de font. */
const FIELDS: Record<RefType, (keyof Draft)[]> = {
  book: ["publisher", "place", "doi", "url"],
  "article-journal": ["container", "volume", "issue", "page", "doi", "url"],
  chapter: ["container", "page", "publisher", "place", "doi", "url"],
  webpage: ["container", "url"],
  report: ["publisher", "place", "doi", "url"],
  thesis: ["publisher", "place", "url"],
  document: ["container", "publisher", "place", "doi", "url"],
};
const LABELS: Partial<Record<keyof Draft, (t: RefType) => string>> = {
  container: (ty) => (ty === "article-journal" ? t("Revista") : ty === "chapter" ? t("Títol del llibre") : ty === "webpage" ? t("Lloc web") : t("Publicat a")),
  publisher: (ty) => (ty === "thesis" ? t("Universitat o centre") : ty === "report" ? t("Institució") : t("Editorial")),
  place: () => t("Lloc"),
  volume: () => t("Volum"),
  issue: () => t("Número"),
  page: () => t("Pàgines"),
  doi: () => "DOI",
  url: () => t("Adreça web (URL)"),
};

function Entry({ r }: { r: Ref }) {
  return (
    <>
      {bibEntry(r).map((s, i) => (s.i ? <i key={i}>{s.t}</i> : <span key={i}>{s.t}</span>))}
    </>
  );
}

export type CiteResult = { items: CiteItem[]; refs: Record<string, unknown>[] };

export function CiteDialog({
  refs,
  rawRefs,
  initial,
  cited,
  others = [],
  onClose,
  onDone,
  onRemove,
}: {
  refs: Ref[];
  /** Les fonts tal com són al frontmatter (per conservar-ne les claus desconegudes). */
  rawRefs: Record<string, unknown>[];
  initial: CiteItem[] | null;
  /** Claus citades en altres llocs del document (no es poden eliminar). */
  cited: Set<string>;
  /** Fonts dels altres documents de la biblioteca (vegeu `libraryRefs`). */
  others?: LibraryRef[];
  onClose: () => void;
  onDone: (r: CiteResult) => void;
  onRemove?: () => void;
}) {
  const [list, setList] = useState<Ref[]>(refs);
  const [raw, setRaw] = useState<Record<string, unknown>[]>(rawRefs);
  const [picked, setPicked] = useState<CiteItem[]>(initial ?? []);
  const [q, setQ] = useState("");
  // Sense fonts (ni al document ni a la resta de la biblioteca), el formulari s'obre directament.
  // «Cerca articles» (de la cinta o el menú) obre el diàleg amb el cercador ja obert.
  const [papers, setPapers] = useState(() => {
    const v = useStore.getState().citeStart === "papers";
    if (v) useStore.setState({ citeStart: null });
    return v;
  });
  const [form, setForm] = useState<{ id: string | null; d: Draft } | null>(refs.length || others.length || papers ? null : { id: null, d: emptyDraft });
  const changed = raw !== rawRefs;
  /** Importar fonts: per DOI (doi.org) o des d'un fitxer BibTeX (Zotero, Mendeley…). */
  const [imp, setImp] = useState<{ doi: string; bib: string; busy: boolean; msg: string; err: boolean } | null>(null);

  const addImported = (csl: Record<string, unknown>[]) => {
    const taken = new Set(list.map((r) => r.id));
    const fresh: Record<string, unknown>[] = [];
    for (const c of csl) {
      // Una clau que ja existeix rep una lletra (no es trepitja cap font del document).
      const r0 = readRefs([c])[0];
      if (!r0) continue;
      const id = taken.has(r0.id) ? newRefId(r0, taken) : r0.id;
      taken.add(id);
      fresh.push({ ...c, id });
    }
    const refsNew = readRefs(fresh);
    setList([...list, ...refsNew]);
    setRaw([...raw, ...fresh]);
    setPicked((p) => [...p, ...refsNew.map((r) => ({ id: r.id }))]);
    return refsNew.length;
  };

  const importDoi = async () => {
    if (!imp) return;
    setImp({ ...imp, busy: true, msg: t("Buscant a doi.org…"), err: false });
    try {
      const csl = await fetchDoi(imp.doi, list.map((r) => r.id));
      addImported([csl]);
      setImp(null);
    } catch (e) {
      setImp({ ...imp, busy: false, msg: e instanceof Error ? e.message : String(e), err: true });
    }
  };

  /** Zotero: les darreres fonts o les que coincideixen amb la cerca. */
  const [zot, setZot] = useState<{ q: string; items: { csl: Record<string, unknown>; ref: Ref }[] | null; busy: boolean; err: string } | null>(null);
  const zotSearch = async (q: string) => {
    setZot((z) => ({ q, items: z?.items ?? null, busy: true, err: "" }));
    try {
      const csl = await zoteroSearch(q);
      const items = csl.map((c) => ({ csl: c, ref: readRefs([fromCslJson(c, [])])[0] })).filter((x) => !!x.ref);
      setZot((z) => (z && z.q === q ? { ...z, items, busy: false } : z));
    } catch (e) {
      setZot((z) => z && { ...z, items: null, busy: false, err: e instanceof Error ? e.message : String(e) });
    }
  };
  const zotTimer = useRef<number | undefined>(undefined);
  const mineKeys = useMemo(() => new Set(list.map(refKey)), [list]);

  const importBib = (text: string) => {
    const n = addImported(parseBibtex(text));
    if (n) setImp(null);
    else setImp((i) => i && { ...i, bib: text, msg: t("No hi he trobat cap entrada de BibTeX (han de començar per @book{, @article{…)."), err: true });
  };

  const shown = useMemo(() => {
    const f = fold(q.trim(), true, false);
    if (!f) return list;
    return list.filter((r) => fold(`${r.author.map(nameLine).join(" ")} ${r.year ?? ""} ${r.title} ${r.container ?? ""} ${r.id}`, true, false).includes(f));
  }, [list, q]);

  // Les dels altres documents que encara no s'han afegit a aquest, filtrades per la cerca.
  const shownOthers = useMemo(() => {
    const mine = new Set(list.map(refKey));
    const f = fold(q.trim(), true, false);
    return others
      .filter((o) => !mine.has(refKey(o.ref)))
      .filter((o) => !f || fold(`${o.ref.author.map(nameLine).join(" ")} ${o.ref.year ?? ""} ${o.ref.title} ${o.ref.container ?? ""} ${o.from}`, true, false).includes(f))
      .slice(0, 50);
  }, [others, list, q]);

  const toggle = (id: string) => setPicked((p) => (p.some((x) => x.id === id) ? p.filter((x) => x.id !== id) : [...p, { id }]));
  const setLoc = (id: string, locator: string) => setPicked((p) => p.map((x) => (x.id === id ? { id, ...(locator ? { locator } : {}) } : x)));

  const saveForm = () => {
    if (!form) return;
    const old = form.id ? list.find((r) => r.id === form.id) : undefined;
    const id = form.id ?? newRefId(refOf(form.d, ""), list.map((r) => r.id));
    const r = refOf(form.d, id, old?.raw);
    const csl = toCsl(r);
    r.raw = csl;
    if (old) {
      setList(list.map((x) => (x.id === id ? r : x)));
      setRaw(raw.map((x) => (x.id === id ? csl : x)));
    } else {
      setList([...list, r]);
      setRaw([...raw, csl]);
      setPicked((p) => [...p, { id }]);
    }
    setForm(null);
    setQ("");
  };

  const deleteRef = (id: string) => {
    setList(list.filter((r) => r.id !== id));
    setRaw(raw.filter((r) => r.id !== id));
    setPicked((p) => p.filter((x) => x.id !== id));
    setForm(null);
  };

  const preview = form ? refOf(form.d, form.id ?? "") : null;
  const canSave = !!form && (form.d.title.trim() !== "" || form.d.authors.trim() !== "");
  const byId = new Map(list.map((r) => [r.id, r]));
  const editing = initial != null;

  return (
    <Dialog className="modal citedlg" labelledBy="citeTitle" onClose={onClose}>
      <h2 id="citeTitle">{form ? (form.id ? t("Edita la font") : t("Font nova")) : editing ? t("Canvia la citació") : t("Citació")}</h2>
      <button className="xbtn" title={t("Tanca")} aria-label={t("Tanca")} onClick={onClose}>
        <Icon name="x" />
      </button>

      {form ? (
        <div className="cite-form">
          <div className="cite-grid">
            <label className="wide">
              {t("Tipus")}
              <select value={form.d.type} onChange={(e) => setForm({ ...form, d: { ...form.d, type: e.target.value as RefType } })}>
                {(Object.keys(REF_TYPES) as RefType[]).map((ty) => (
                  <option key={ty} value={ty}>
                    {REF_TYPES[ty]}
                  </option>
                ))}
              </select>
            </label>
            <label className="wide">
              {t("Autors")}
              <textarea
                rows={2}
                autoFocus
                value={form.d.authors}
                placeholder={"Ferrer, Laia\nPuig, Marc"}
                onChange={(e) => setForm({ ...form, d: { ...form.d, authors: e.target.value } })}
              />
              <small>{t("Un per línia: «Cognom, Nom». Sense coma es posa tal qual, per exemple una institució.")}</small>
            </label>
            <label className="wide">
              {t("Títol|font")}
              <input value={form.d.title} onChange={(e) => setForm({ ...form, d: { ...form.d, title: e.target.value } })} />
            </label>
            <label>
              {t("Any")}
              <input inputMode="numeric" value={form.d.year} placeholder="2024" onChange={(e) => setForm({ ...form, d: { ...form.d, year: e.target.value.replace(/[^\d]/g, "").slice(0, 4) } })} />
            </label>
            {FIELDS[form.d.type].map((k) => (
              <label key={k} className={k === "container" || k === "url" || k === "publisher" ? "wide" : ""}>
                {LABELS[k]!(form.d.type)}
                <input value={form.d[k]} onChange={(e) => setForm({ ...form, d: { ...form.d, [k]: e.target.value } })} />
              </label>
            ))}
          </div>
          {preview && canSave && (
            <div className="cite-preview" aria-live="polite">
              <span className="plabel">{t("A la bibliografia")}</span>
              <p>
                <Entry r={preview} />
              </p>
            </div>
          )}
          <div className="mfoot">
            <div>
              {!form.id && (
                <button className="btn ghost" onClick={() => {
                  setForm(null);
                  setImp({ doi: "", bib: "", busy: false, msg: "", err: false });
                }}>
                  {t("Importa per DOI o BibTeX")}
                </button>
              )}
              {form.id && (
                <button
                  className="btn ghost danger"
                  disabled={cited.has(form.id)}
                  title={cited.has(form.id) ? t("Aquesta font es cita en altres llocs del document") : undefined}
                  onClick={() => deleteRef(form.id!)}
                >
                  {t("Elimina la font")}
                </button>
              )}
            </div>
            <div className="mfoot-r">
              {(list.length > 0 || others.length > 0) && (
                <button className="btn ghost" onClick={() => setForm(null)}>
                  {t("Torna a la llista")}
                </button>
              )}
              <button className="btn" disabled={!canSave} onClick={saveForm}>
                {form.id ? t("Desa la font") : t("Afegeix la font")}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <p className="muted">{t("Tria les fonts que cites aquí. Sortiran a la bibliografia del document.")}</p>
          <div className="cite-tools">
            <input className="cite-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Cerca per autor, títol o any")} aria-label={t("Cerca una font")} autoFocus />
            <button className="btn ghost" onClick={() => setForm({ id: null, d: emptyDraft })}>
              <Icon name="plus" /> {t("Font nova")}
            </button>
            <button className={`btn ghost ${papers ? "on" : ""}`} aria-expanded={papers} onClick={() => (setPapers(!papers), setImp(null))}>
              <Icon name="paper" /> {t("Cerca articles")}
            </button>
            <button className="btn ghost" aria-expanded={imp != null} onClick={() => (setImp(imp ? null : { doi: "", bib: "", busy: false, msg: "", err: false }), setPapers(false))}>
              {t("Importa")}
            </button>
          </div>
          {papers && <PaperSearch have={mineKeys} onAdd={(csl) => addImported([fromCslJson(csl, list.map((r) => r.id))])} />}
          {imp && (
            <div className="cite-import">
              <div className="cite-zot">
                <span className="cite-zot-h">
                  {t("Des de Zotero")}
                  {!zot && (
                    <button className="btn ghost" onClick={() => void zotSearch("")}>
                      {t("Connecta amb Zotero")}
                    </button>
                  )}
                </span>
                {zot && (
                  <>
                    <input
                      type="search"
                      value={zot.q}
                      placeholder={t("Cerca a Zotero per títol, autor o any")}
                      aria-label={t("Cerca a Zotero")}
                      onChange={(e) => {
                        const q = e.target.value;
                        setZot({ ...zot, q });
                        clearTimeout(zotTimer.current);
                        zotTimer.current = window.setTimeout(() => void zotSearch(q), 300);
                      }}
                    />
                    {zot.err && (
                      <p className="cite-import-msg err" role="alert">
                        {zot.err}
                      </p>
                    )}
                    {zot.items && (
                      <div className="cite-zot-list" aria-busy={zot.busy}>
                        {!zot.items.length && <p className="hint">{zot.q ? t("Cap font de Zotero coincideix amb la cerca.") : t("La biblioteca de Zotero és buida.")}</p>}
                        {zot.items.map(({ csl, ref }, i) => {
                          const have = mineKeys.has(refKey(ref));
                          return (
                            <div key={i} className="cite-zot-row">
                              <span>
                                <b>{authorsShort(ref) || t("Sense autor")}</b> {ref.year ? `(${ref.year})` : ""} · {ref.title}
                              </span>
                              <button className="btn ghost" disabled={have} onClick={() => addImported([fromCslJson(csl, list.map((r) => r.id))])}>
                                {have ? t("Ja hi és") : t("Afegeix")}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
              <label>
                {t("Per DOI")}
                <span className="cite-import-row">
                  <input
                    value={imp.doi}
                    placeholder="10.1038/nature12373"
                    autoFocus
                    onChange={(e) => setImp({ ...imp, doi: e.target.value })}
                    onKeyDown={(e) => e.key === "Enter" && imp.doi.trim() && !imp.busy && void importDoi()}
                  />
                  <button className="btn" disabled={!imp.doi.trim() || imp.busy} onClick={() => void importDoi()}>
                    {t("Busca")}
                  </button>
                </span>
              </label>
              <label>
                {t("Des de BibTeX (Zotero, Mendeley…)")}
                <textarea rows={3} value={imp.bib} placeholder={t("Enganxa-hi les entrades @book{…}")} onChange={(e) => setImp({ ...imp, bib: e.target.value })} />
              </label>
              <span className="cite-import-row">
                <label className="btn ghost filebtn">
                  {t("Tria un fitxer .bib")}
                  <input
                    type="file"
                    accept=".bib,.bibtex,text/plain"
                    hidden
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) importBib(await f.text());
                    }}
                  />
                </label>
                <button className="btn" disabled={!imp.bib.trim()} onClick={() => importBib(imp.bib)}>
                  {t("Afegeix les fonts")}
                </button>
              </span>
              {imp.msg && (
                <p className={imp.err ? "cite-import-msg err" : "cite-import-msg"} role={imp.err ? "alert" : "status"}>
                  {imp.msg}
                </p>
              )}
            </div>
          )}
          <div className="cite-list" role="group" aria-label={t("Fonts del document")}>
            {shown.map((r) => {
              const on = picked.some((x) => x.id === r.id);
              return (
                <div key={r.id} className={`cite-row ${on ? "on" : ""}`}>
                  <button type="button" role="checkbox" aria-checked={on} className="cite-pick" onClick={() => toggle(r.id)}>
                    <span className="cite-box" aria-hidden="true">
                      {on && <Icon name="check" />}
                    </span>
                    <span className="cite-txt">
                      <b>
                        {authorsShort(r)} · {r.year ?? t("s. d.")}
                      </b>
                      <span>{r.title || t("Sense títol")}</span>
                    </span>
                  </button>
                  <button type="button" className="cite-edit" title={t("Edita la font")} aria-label={t("Edita la font {title}", { title: r.title })} onClick={() => setForm({ id: r.id, d: draftOf(r) })}>
                    <Icon name="note" />
                  </button>
                </div>
              );
            })}
            {!shown.length && <p className="hint">{q.trim() ? t("Cap font no coincideix amb «{q}».", { q }) : others.length ? t("Aquest document encara no té cap font. Tria'n una d'altres documents, afegeix-ne una de nova o importa-la.") : t("Encara no hi ha cap font. Afegeix-ne una de nova o importa-la.")}</p>}
          </div>
          {shownOthers.length > 0 && (
            <div className="cite-list cite-others" role="group" aria-labelledby="citeOthers">
              <span className="plabel" id="citeOthers">
                {t("Fonts d'altres documents")}
              </span>
              {shownOthers.map((o) => (
                <div key={refKey(o.ref)} className="cite-row">
                  <button type="button" className="cite-pick" title={t("Afegeix-la a aquest document i cita-la")} onClick={() => addImported([o.raw])}>
                    <span className="cite-box cite-add" aria-hidden="true">
                      <Icon name="plus" />
                    </span>
                    <span className="cite-txt">
                      <b>
                        {authorsShort(o.ref)} · {o.ref.year ?? t("s. d.")}
                      </b>
                      <span>{o.ref.title || t("Sense títol")}</span>
                      <small>{t("A «{doc}»", { doc: o.from })}</small>
                    </span>
                  </button>
                </div>
              ))}
            </div>
          )}
          {picked.length > 0 && (
            <div className="cite-picked">
              <span className="plabel">{t("Pàgina o lloc (opcional)")}</span>
              {picked.map((p) => {
                const r = byId.get(p.id);
                return (
                  <label key={p.id} className="cite-loc">
                    <span>{r ? `${authorsShort(r)}, ${r.year ?? t("s. d.")}` : p.id}</span>
                    <input value={p.locator ?? ""} placeholder={t("23, 23-25 o cap. 3")} onChange={(e) => setLoc(p.id, e.target.value)} />
                  </label>
                );
              })}
            </div>
          )}
          <div className="mfoot">
            <div>
              {onRemove && (
                <button className="btn ghost danger" onClick={onRemove}>
                  {t("Treu la citació")}
                </button>
              )}
            </div>
            <div className="mfoot-r">
              <button className="btn ghost" onClick={onClose}>
                {t("Cancel·la")}
              </button>
              <button className="btn" disabled={!picked.length && !changed} onClick={() => onDone({ items: picked.filter((p) => byId.has(p.id)), refs: raw })}>
                {picked.length ? (editing ? t("Desa") : t("Insereix")) : t("Desa les fonts")}
              </button>
            </div>
          </div>
        </>
      )}
    </Dialog>
  );
}
