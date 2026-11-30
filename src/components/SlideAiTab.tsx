// Pestanya «IA» de les presentacions: proposar el disseny (tema i disposició de cada diapositiva)
// i escriure diapositives a partir d'un tema o d'un document de la biblioteca.
import { useEffect, useState } from "react";
import { currentProvider, designSlides, draftSlides, type SlideDesign } from "../lib/ai";
import { api } from "../lib/api";
import { parseDoc } from "../lib/doc";
import { blankSlide, LAYOUTS, plain, THEMES, type DeckCfg, type Slide } from "../lib/slides";
import { imagesOf } from "../editor/slideKit";
import { useStore } from "../store";
import { Connect, ServiceFoot, useBusy } from "./AiTab";
import { Icon } from "./Icon";
import { setProvider, type Provider } from "../lib/ai";

type Props = { slides: Slide[]; cfg: DeckCfg; title: string; onApply: (slides: Slide[], cfg?: Partial<DeckCfg>, msg?: string) => void };

export function SlideAiTab(p: Props) {
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [mode, setMode] = useState<"design" | "draft">("design");
  const [provider, setProv] = useState<Provider>(currentProvider);
  useEffect(() => {
    setHasKey(null);
    void api
      .aiKeyGet(provider)
      .then((k) => setHasKey(!!k))
      .catch(() => setHasKey(false));
  }, [provider]);
  const choose = (x: Provider) => {
    setProvider(x);
    setProv(x);
  };
  if (hasKey == null) return <p className="hint">Carregant…</p>;
  if (!hasKey) return <Connect provider={provider} onProvider={choose} onDone={() => setHasKey(true)} />;
  return (
    <div className="aitab">
      <div className="seg sm" role="tablist" aria-label="Què vols fer amb la IA">
        <button role="tab" aria-selected={mode === "design"} className={mode === "design" ? "on" : ""} onClick={() => setMode("design")}>
          Disseny
        </button>
        <button role="tab" aria-selected={mode === "draft"} className={mode === "draft" ? "on" : ""} onClick={() => setMode("draft")}>
          Escriu diapositives
        </button>
      </div>
      {mode === "design" ? <DesignDeck {...p} /> : <Draft {...p} />}
      <ServiceFoot provider={provider} onProvider={choose} onDisconnect={() => void api.aiKeySet("", provider).then(() => setHasKey(false))} />
    </div>
  );
}

const layoutName = (id: string) => LAYOUTS.find((l) => l.id === id)?.name ?? id;

function DesignDeck({ slides, cfg, title, onApply }: Props) {
  const [wish, setWish] = useState("");
  const [prop, setProp] = useState<SlideDesign | null>(null);
  const { busy, error, run } = useBusy();
  const go = async () => {
    const r = await run(() =>
      designSlides({
        title,
        wish: wish.trim() || undefined,
        themes: THEMES.map(({ id, name, bg, fg, accent }) => ({ id, name, bg, fg, accent })),
        slides: slides.map((s) => ({ layout: s.layout, title: plain(s.title), body: plain(s.body), body2: plain(s.body2), images: [s.body, s.body2, ...s.boxes.map((b) => b.md)].flatMap(imagesOf).length })),
      }),
    );
    if (r) setProp(r);
  };
  const changes = prop ? prop.slides.filter((c) => slides[c.index] && (slides[c.index].layout !== c.layout || (slides[c.index].bg || undefined) !== c.bg)) : [];
  const theme = prop ? THEMES.find((t) => t.id === prop.theme) : null;
  const apply = () => {
    if (!prop) return;
    const next = slides.map((s, i) => {
      const c = prop.slides.find((x) => x.index === i);
      return c ? { ...s, layout: c.layout, bg: c.bg } : s;
    });
    onApply(next, { theme: prop.theme }, "Disseny de la IA aplicat");
    setProp(null);
  };
  return (
    <div className="aisec">
      <p className="hint">La IA llegeix el text de cada diapositiva i tria el tema de la presentació i la disposició de cada diapositiva (portada, apartat, dues columnes…). No canvia el text.</p>
      <textarea rows={2} value={wish} placeholder="Si vols, digues com la vols: «sòbria», «per a una classe», «fosca»…" onChange={(e) => setWish(e.target.value)} />
      <button className="btn aigo" disabled={busy} onClick={() => void go()}>
        <Icon name="sparkle" /> {busy ? "Dissenyant…" : prop ? "Proposa'n un altre" : "Proposa un disseny"}
      </button>
      {error && <p className="hint err">{error}</p>}
      {prop && !busy && (
        <div className="aidesign">
          <p className="aiwhy">{prop.explanation}</p>
          <ul className="sai-list">
            <li>
              Tema: <b>{theme?.name}</b>
              {theme && <span className="sw" style={{ background: theme.bg }} />}
              {prop.theme === cfg.theme && " (el mateix d'ara)"}
            </li>
            {changes.slice(0, 8).map((c) => (
              <li key={c.index}>
                Diapositiva {c.index + 1}: {slides[c.index].layout === c.layout ? <>{layoutName(c.layout)}, {c.bg ? "amb un fons propi" : "amb el fons del tema"}</> : <>{layoutName(slides[c.index].layout)} → <b>{layoutName(c.layout)}</b></>}
                {c.bg && <span className="sw" style={{ background: c.bg }} title={`Fons ${c.bg}`} />}
              </li>
            ))}
            {changes.length > 8 && <li>I {changes.length - 8} més</li>}
            {!changes.length && <li>Les disposicions ja són les que proposa.</li>}
          </ul>
          <div className="aiacts">
            <button className="btn" onClick={apply}>
              <Icon name="check" /> Aplica
            </button>
            <button className="btn ghost" onClick={() => setProp(null)}>
              Descarta
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const LANGS: [string, string][] = [
  ["català", "Català"],
  ["castellano (Spanish)", "Castellà"],
  ["English", "Anglès"],
];

function Draft({ slides, onApply }: Props) {
  const links = useStore((s) => s.links);
  const current = useStore((s) => s.current);
  const [topic, setTopic] = useState("");
  const [src, setSrc] = useState("");
  const [count, setCount] = useState(8);
  const [lang, setLang] = useState(LANGS[0][0]);
  const [where, setWhere] = useState<"end" | "replace">(() => (slides.length <= 2 ? "replace" : "end"));
  const { busy, error, run, setError } = useBusy();
  const docs = (links?.docs ?? []).filter((d) => d.path !== current && d.props.kind !== "slides").sort((a, b) => a.title.localeCompare(b.title, "ca"));

  const go = async () => {
    if (!topic.trim() && !src) {
      setError("Escriu de què ha de parlar o tria un document.");
      return;
    }
    const r = await run(async () => {
      let source: string | undefined;
      let t = topic.trim();
      if (src) {
        source = parseDoc(await api.read(src)).body;
        if (!t) t = `Una presentació a partir del document «${docs.find((d) => d.path === src)?.title ?? ""}»`;
      }
      return draftSlides({ topic: t, source, count, lang });
    });
    if (!r?.length) return;
    const made: Slide[] = r.map((d) => ({ ...blankSlide(d.layout), title: d.title.trim(), body: d.body.trim(), body2: d.layout === "two" ? d.body2.trim() : "", notes: d.notes.trim() }));
    onApply(where === "replace" ? made : [...slides, ...made], undefined, `${made.length} diapositives noves`);
  };

  return (
    <div className="aisec">
      <p className="hint">La IA escriu les diapositives (títol, punts i notes de l'orador) a partir d'un tema o d'un document teu. Després les pots canviar com vulguis.</p>
      <textarea rows={3} value={topic} placeholder="De què ha de parlar? Per exemple: «La Revolució Industrial, per a alumnes de 4t d'ESO»" onChange={(e) => setTopic(e.target.value)} />
      <label className="airow">
        <span className="field-l">A partir de</span>
        <select value={src} onChange={(e) => setSrc(e.target.value)} aria-label="Document de la biblioteca">
          <option value="">Cap document (només el tema)</option>
          {docs.map((d) => (
            <option key={d.path} value={d.path}>
              {d.title}
            </option>
          ))}
        </select>
      </label>
      <label className="airow">
        <span className="field-l">Idioma</span>
        <select value={lang} onChange={(e) => setLang(e.target.value)}>
          {LANGS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className="airow">
        <span className="field-l">Quantes</span>
        <input type="range" min={3} max={20} value={count} onChange={(e) => setCount(+e.target.value)} aria-label="Nombre de diapositives" />
        <span className="sai-n">{count}</span>
      </label>
      <div className="seg sm" role="radiogroup" aria-label="On van les diapositives noves">
        <button role="radio" aria-checked={where === "end"} className={where === "end" ? "on" : ""} onClick={() => setWhere("end")}>
          Afegeix-les al final
        </button>
        <button role="radio" aria-checked={where === "replace"} className={where === "replace" ? "on" : ""} onClick={() => setWhere("replace")}>
          Substitueix-les totes
        </button>
      </div>
      <button className="btn aigo" disabled={busy} onClick={() => void go()}>
        <Icon name="sparkle" /> {busy ? "Escrivint… (pot trigar un minut)" : "Escriu les diapositives"}
      </button>
      {error && <p className="hint err">{error}</p>}
    </div>
  );
}
