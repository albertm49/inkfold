// Pestanya «IA» del panell: revisar el text segons l'idioma, ajudar a redactar i proposar el disseny.
// Tot passa per src/lib/ai.ts (Claude, ChatGPT o Gemini). Res es canvia al document sense que ho acceptis.
import type { Editor as TEditor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import type { Node as PMNode } from "@tiptap/pm/model";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useRef, useState } from "react";
import { AI_LANGS, AiError, currentModel, keyLooksLike, verifyKey, currentProvider, designDocument, listModels, modelLabel, PROVIDERS, reviewText, setModel, setProvider, WRITE_ACTIONS, writeText, type AiEdit, type AiLang, type Provider, type WriteAction } from "../lib/ai";
import { api, errMsg } from "../lib/api";
import { t } from "../i18n";
import { LtError, ltReview } from "../lib/langtool";
import type { PageCfg } from "../lib/page";
import { useStore } from "../store";
import { Icon } from "./Icon";

type Mode = "review" | "write" | "design";

/* ---------- Text del document amb les posicions ---------- */

/** Text d'un tros del document (un bloc per línia en blanc) i la posició al document de cada caràcter. */
function textWithMap(doc: PMNode, from: number, to: number) {
  let text = "";
  const map: number[] = [];
  let first = true;
  doc.nodesBetween(from, to, (n, pos) => {
    if (!n.isTextblock) return true;
    if (!first) {
      text += "\n\n";
      map.push(-1, -1);
    }
    first = false;
    n.forEach((c, off) => {
      const start = pos + 1 + off;
      if (!c.isText) return; // notes, cites i altres àtoms en línia no s'envien
      const tx = c.text ?? "";
      for (let i = 0; i < tx.length; i++) {
        const p = start + i;
        if (p < from || p >= to) continue;
        text += tx[i];
        map.push(p);
      }
    });
    return false;
  });
  return { text, map };
}

/** On és un tros de text dins del document (null si ja no hi és o travessa blocs). */
function locate(doc: PMNode, from: number, to: number, needle: string): { from: number; to: number } | null {
  const { text, map } = textWithMap(doc, from, to);
  const i = text.indexOf(needle);
  if (i < 0) return null;
  const a = map[i];
  const b = map[i + needle.length - 1];
  if (a < 0 || b < 0) return null;
  // Contigu: si hi ha un àtom pel mig (una nota), no es toca.
  if (b - a !== needle.length - 1) return null;
  return { from: a, to: b + 1 };
}

/** El tros sobre el qual treballa la IA: la selecció, el paràgraf on hi ha el cursor o el document sencer. */
function scopeRange(e: TEditor, scope: "sel" | "para" | "doc") {
  const { state } = e;
  if (scope === "doc") return { from: 0, to: state.doc.content.size };
  const sel = state.selection;
  if (scope === "sel" && !sel.empty) return { from: sel.from, to: sel.to };
  const $f = sel.$from;
  for (let d = $f.depth; d > 0; d--) if ($f.node(d).isTextblock) return { from: $f.before(d), to: $f.after(d) };
  return { from: sel.from, to: sel.to };
}

function docOutline(doc: PMNode) {
  const heads: string[] = [];
  doc.forEach((n) => {
    if (n.type.name === "heading") heads.push(`${"#".repeat(Number(n.attrs.level) || 1)} ${n.textContent}`);
  });
  return heads.join("\n");
}

const KIND_LABEL: Record<AiEdit["kind"], string> = { ortografia: t("Ortografia"), gramàtica: t("Gramàtica"), puntuació: t("Puntuació"), estil: t("Estil") };

/* ---------- Pestanya ---------- */

export function AiTab({ editor, cfg, onPage, title }: { editor: TEditor; cfg: PageCfg; onPage: (c: PageCfg) => void; title: string }) {
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  // Es torna a pintar quan canvia la selecció (els botons depenen de si n'hi ha).
  useEditorState({ editor, selector: ({ editor: e }) => (e ? `${e.state.selection.from}-${e.state.selection.to}` : "") });
  const [mode, setMode] = useState<Mode>(() => (useStore.getState().aiMode as Mode) || "review");
  const aiMode = useStore((s) => s.aiMode);
  useEffect(() => {
    if (aiMode) setMode(aiMode as Mode);
  }, [aiMode]);
  const [provider, setProv] = useState<Provider>(currentProvider);
  useEffect(() => {
    setHasKey(null);
    void api
      .aiKeyGet(provider)
      .then((k) => setHasKey(!!k))
      .catch(() => setHasKey(false));
  }, [provider]);
  const choose = (p: Provider) => {
    setProvider(p);
    setProv(p);
  };

  if (hasKey == null) return <p className="hint">{t("Carregant…")}</p>;
  if (!hasKey)
    return (
      <div className="aitab">
        <h3 className="psec">{t("Revisa sense clau")}</h3>
        <p className="hint">{t("L'ortografia i la gramàtica es poden revisar sense cap compte, amb LanguageTool (gratuït; regles de català de Softcatalà). El text s'envia a languagetool.org.")}</p>
        <Review editor={editor} engine="lt" />
        <div className="aisep">
          <Connect provider={provider} onProvider={choose} onDone={() => setHasKey(true)} />
        </div>
      </div>
    );
  return (
    <div className="aitab">
      <div className="seg sm" role="tablist" aria-label={t("Què vols fer amb la IA")}>
        {(
          [
            ["review", t("Revisa")],
            ["write", t("Redacta")],
            ["design", t("Disseny")],
          ] as const
        ).map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? "on" : ""} onClick={() => setMode(m)}>
            {l}
          </button>
        ))}
      </div>
      {mode === "review" && <Review editor={editor} engine="choose" />}
      {mode === "write" && <Write editor={editor} />}
      {mode === "design" && <Design editor={editor} cfg={cfg} onPage={onPage} title={title} />}
      <ServiceFoot provider={provider} onProvider={choose} onDisconnect={() => void api.aiKeySet("", provider).then(() => setHasKey(false))} />
    </div>
  );
}

/** Peu del panell: quin servei i quin model es fan servir, i com canviar-los. */
export function ServiceFoot({ provider, onProvider, onDisconnect }: { provider: Provider; onProvider: (p: Provider) => void; onDisconnect: () => void }) {
  const P = PROVIDERS[provider];
  const [models, setModels] = useState<string[] | null>(null);
  const [model, setM] = useState(() => currentModel(provider));
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setM(currentModel(provider));
    setModels(null);
    if (provider === "claude") return;
    let alive = true;
    void listModels(provider)
      .then((l) => {
        if (!alive) return;
        setModels(l);
        // Primer cop: el model recomanat de la llista.
        if (!currentModel(provider) && l[0]) {
          setModel(provider, l[0]);
          setM(l[0]);
        }
      })
      .catch(() => alive && setModels([]));
    return () => {
      alive = false;
    };
  }, [provider]);
  return (
    <div className="aifoot">
      <p className="hint">
        {(() => {
          const [a, b] = t("Fa servir {name} ({model}). El text que hi envies surt de l'ordinador cap a {company}.", { model: provider === "claude" ? modelLabel("claude") : model || "…", company: P.company }).split("{name}");
          return (
            <>
              {a}
              <b>{P.name}</b>
              {b}
            </>
          );
        })()}
      </p>
      {provider !== "claude" && models && models.length > 0 && (
        <label className="ai-model">
          {t("Model")}
          <select
            value={model}
            onChange={(e) => {
              setModel(provider, e.target.value);
              setM(e.target.value);
            }}
          >
            {[...new Set([model, ...models].filter(Boolean))].map((m) => (
              <option key={m} value={m}>
                {m}
                {m === models[0] ? ` (${t("recomanat")})` : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="hint">
        <button className="linkbtn" aria-expanded={open} onClick={() => setOpen(!open)}>
          {t("Canvia de servei")}
        </button>
        {" · "}
        <button className="linkbtn" onClick={onDisconnect}>
          {t("Desconnecta {name}", { name: P.name })}
        </button>
      </p>
      {open && <ProviderPicker value={provider} onChange={(p) => (onProvider(p), setOpen(false))} />}
    </div>
  );
}

function ProviderPicker({ value, onChange }: { value: Provider; onChange: (p: Provider) => void }) {
  return (
    <div className="seg sm ai-prov" role="radiogroup" aria-label={t("Servei d'IA")}>
      {(Object.keys(PROVIDERS) as Provider[]).map((p) => (
        <button key={p} type="button" role="radio" aria-checked={value === p} className={value === p ? "on" : ""} onClick={() => onChange(p)}>
          {PROVIDERS[p].name}
        </button>
      ))}
    </div>
  );
}

export function Connect({ provider, onProvider, onDone }: { provider: Provider; onProvider: (p: Provider) => void; onDone: () => void }) {
  const [key, setKey] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const P = PROVIDERS[provider];
  return (
    <form
      className="aiconnect"
      onSubmit={async (e) => {
        e.preventDefault();
        const k = key.trim();
        const other = keyLooksLike(k);
        if (other && other !== provider) {
          setErr(t("Aquesta clau sembla de {other}, no de {name}. Tria {other} a dalt o enganxa una clau de {name}.", { other: PROVIDERS[other].name, name: P.name }));
          return;
        }
        setErr(null);
        setChecking(true);
        try {
          await api.aiKeySet(k, provider);
          // Es prova la clau amb el servei: si la rebutja, no es queda desada.
          const bad = await verifyKey(provider);
          if (bad && bad.kind === "auth") {
            await api.aiKeySet("", provider);
            setErr(t("{name} no accepta aquesta clau. Revisa que l'hagis copiada sencera.", { name: P.name }));
            return;
          }
          if (bad && bad.kind === "net") setErr(null);
          setKey("");
          onDone();
        } catch (er) {
          setErr(errMsg(er));
        } finally {
          setChecking(false);
        }
      }}
    >
      <Icon name="sparkle" />
      <h3>{t("Connecta la IA")}</h3>
      <p>{t("La IA revisa l'ortografia i la gramàtica en l'idioma del text, t'ajuda a redactar i et proposa un disseny per al document. Funciona amb Claude, ChatGPT o Gemini, amb una clau de l'API teva.")}</p>
      <ProviderPicker
        value={provider}
        onChange={(p) => {
          setErr(null);
          onProvider(p);
        }}
      />
      <ol>
        <li>
          {(() => {
            const [a, b] = t("Crea una clau de {name} a {link}.", { name: P.name }).split("{link}");
            return (
              <>
                {a}
                <button type="button" className="linkbtn" onClick={() => void openUrl(P.keyUrl)}>
                  {P.keyUrlLabel}
                </button>
                {b}
              </>
            );
          })()}
        </li>
        <li>{t("Enganxa-la aquí. Es desa al teu ordinador, fora de la biblioteca, i només la fa servir aquest usuari.")}</li>
      </ol>
      <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={t(P.keyHint)} aria-label={t("Clau de l'API de {name}", { name: P.name })} autoComplete="off" spellCheck={false} />
      {err && <span className="hint err">{err}</span>}
      <button className="btn" type="submit" disabled={!key.trim() || checking}>
        {checking ? t("Comprovant la clau…") : t("Connecta")}
      </button>
    </form>
  );
}

export function useBusy() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    setBusy(true);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError(e instanceof AiError ? e.message : errMsg(e));
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}

/* ---------- Revisa ---------- */

function Review({ editor, engine: fixed }: { editor: TEditor; engine: "lt" | "choose" }) {
  const [eng, setEng] = useState<"ai" | "lt">(() => (fixed === "lt" ? "lt" : localStorage.getItem("inkfold.ai.reviewEngine") === "lt" ? "lt" : "ai"));
  const engine = fixed === "lt" ? "lt" : eng;
  const [lang, setLang] = useState<AiLang>(() => (localStorage.getItem("inkfold.ai.lang") as AiLang) || "auto");
  const [style, setStyle] = useState(false);
  const [scope, setScope] = useState<"sel" | "para" | "doc">(editor.state.selection.empty ? "para" : "sel");
  const [result, setResult] = useState<{ language: string; edits: (AiEdit & { state: "open" | "done" | "skip" })[]; range: { from: number; to: number } } | null>(null);
  const { busy, error, run, setError } = useBusy();

  const go = async () => {
    const range = scopeRange(editor, scope);
    const { text } = textWithMap(editor.state.doc, range.from, range.to);
    if (!text.trim()) {
      setError(t("No hi ha text per revisar aquí."));
      return;
    }
    setResult(null);
    let streamed = false;
    const r = await run(async () => {
      if (engine === "ai")
        return reviewText(text, lang, style, (part) => {
          // Els canvis de cada tros surten tan aviat com arriben, sense esperar la resta del document.
          streamed = true;
          setResult((prev) => ({ language: prev?.language || part.language, range, edits: [...(prev?.edits ?? []), ...part.edits.map((e) => ({ ...e, state: "open" as const }))] }));
        });
      try {
        return await ltReview(text, lang, style);
      } catch (e) {
        throw e instanceof LtError ? new AiError("other", e.message) : e;
      }
    });
    if (r && !streamed) setResult({ language: r.language, edits: r.edits.map((e) => ({ ...e, state: "open" })), range });
  };

  // Les posicions canvien quan s'accepta un canvi: es busca sempre el tros a l'estat actual.
  const currentRange = () => {
    if (!result) return null;
    return scope === "doc" ? { from: 0, to: editor.state.doc.content.size } : { from: Math.max(0, result.range.from - 2), to: Math.min(editor.state.doc.content.size, result.range.to + 400) };
  };
  const find = (e: AiEdit) => {
    const r = currentRange();
    return r ? locate(editor.state.doc, r.from, r.to, e.original) : null;
  };
  const apply = (k: number) => {
    if (!result) return false;
    const e = result.edits[k];
    const at = find(e);
    if (!at) {
      setResult({ ...result, edits: result.edits.map((x, i) => (i === k ? { ...x, state: "skip" } : x)) });
      return false;
    }
    editor.chain().focus().command(({ tr }) => (tr.insertText(e.replacement, at.from, at.to), true)).run();
    setResult((cur) => (cur ? { ...cur, edits: cur.edits.map((x, i) => (i === k ? { ...x, state: "done" } : x)) } : cur));
    return true;
  };
  const show = (e: AiEdit) => {
    const at = find(e);
    if (at) editor.chain().setTextSelection(at).scrollIntoView().run();
  };

  const open = result?.edits.filter((e) => e.state === "open").length ?? 0;
  return (
    <div className="aisec">
      {fixed === "choose" && (
        <div className="seg sm" role="radiogroup" aria-label={t("Amb què es revisa")}>
          {(
            [
              ["ai", t("Amb la IA")],
              ["lt", t("Amb LanguageTool (gratuït)")],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              role="radio"
              aria-checked={engine === k}
              className={engine === k ? "on" : ""}
              onClick={() => {
                setEng(k);
                setResult(null);
                try {
                  localStorage.setItem("inkfold.ai.reviewEngine", k);
                } catch {
                  /* ignorat */
                }
              }}
            >
              {l}
            </button>
          ))}
        </div>
      )}
      <div className="airow">
        <label className="field-l" htmlFor="aiLang">
          {t("Idioma")}
        </label>
        <select
          id="aiLang"
          value={lang}
          onChange={(e) => {
            setLang(e.target.value as AiLang);
            localStorage.setItem("inkfold.ai.lang", e.target.value);
          }}
        >
          {(Object.keys(AI_LANGS) as AiLang[]).map((l) => (
            <option key={l} value={l}>
              {t(AI_LANGS[l])}
            </option>
          ))}
        </select>
      </div>
      <div className="seg sm" role="radiogroup" aria-label={t("Què vols revisar")}>
        {(
          [
            ["sel", t("La selecció")],
            ["para", t("Aquest paràgraf")],
            ["doc", t("Tot")],
          ] as const
        ).map(([s, l]) => (
          <button key={s} role="radio" aria-checked={scope === s} className={scope === s ? "on" : ""} disabled={s === "sel" && editor.state.selection.empty} onClick={() => setScope(s)}>
            {l}
          </button>
        ))}
      </div>
      <label className="chk">
        <input type="checkbox" checked={style} onChange={(e) => setStyle(e.target.checked)} /> {t("Suggereix també millores d'estil")}
      </label>
      <button className="btn aigo" disabled={busy} onClick={() => void go()}>
        <Icon name="sparkle" /> {busy ? t("Revisant…") : t("Revisa")}
      </button>
      {error && <p className="hint err">{error}</p>}
      {result && (
        <div className="aires">
          <p className="hint">
            {busy ? t("{n} canvis fins ara · encara revisant la resta…", { n: result.edits.length }) : result.edits.length === 1 ? t("1 canvi proposat · {lang}", { lang: result.language }) : result.edits.length ? t("{n} canvis proposats · {lang}", { n: result.edits.length, lang: result.language }) : t("Cap error trobat · {lang}", { lang: result.language })}
          </p>
          {open > 1 && !busy && (
            <button
              className="btn ghost"
              onClick={() => {
                result.edits.forEach((e, k) => e.state === "open" && apply(k));
              }}
            >
              {t("Accepta'ls tots ({n})", { n: open })}
            </button>
          )}
          {result.edits.map((e, k) => (
            <div key={k} className={`aiedit ${e.state}`} onMouseEnter={() => e.state === "open" && show(e)}>
              <span className={`aikind k-${e.kind}`}>{KIND_LABEL[e.kind]}</span>
              <p className="aidiff">
                <del>{e.original}</del> <span aria-hidden="true">→</span> <ins>{e.replacement}</ins>
              </p>
              <p className="aiwhy">{e.reason}</p>
              {e.state === "open" ? (
                <div className="aiacts">
                  <button className="btn" onClick={() => apply(k)}>
                    {t("Accepta")}
                  </button>
                  <button className="btn ghost" onClick={() => setResult({ ...result, edits: result.edits.map((x, i) => (i === k ? { ...x, state: "skip" } : x)) })}>
                    {t("Descarta")}
                  </button>
                </div>
              ) : (
                <span className="hint">{e.state === "done" ? t("Acceptat") : t("Descartat")}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Redacta ---------- */

const LANGS_TO = ["anglès", "castellà", "català", "francès", "alemany", "italià", "portuguès"];

function Write({ editor }: { editor: TEditor }) {
  const [instruction, setInstruction] = useState("");
  const [to, setTo] = useState("anglès");
  const [out, setOut] = useState<{ text: string; done: boolean; action: WriteAction; range: { from: number; to: number } } | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  const { busy, error, run, setError } = useBusy();
  const sel = editor.state.selection;

  const go = async (action: WriteAction) => {
    const range = action === "continue" && sel.empty ? scopeRange(editor, "para") : scopeRange(editor, "sel");
    const text = editor.state.doc.textBetween(range.from, range.to, "\n\n", " ");
    if (!text.trim() && action !== "custom") {
      setError(t("Selecciona un tros de text, o posa el cursor en un paràgraf."));
      return;
    }
    ctrl.current?.abort();
    ctrl.current = new AbortController();
    setOut({ text: "", done: false, action, range });
    const context = editor.getText().slice(0, 60000);
    const r = await run(() =>
      writeText({ action, text, context, instruction, targetLang: to, signal: ctrl.current!.signal, onText: (txt) => setOut((o) => (o ? { ...o, text: txt } : o)) }),
    );
    setOut((o) => (o && r != null ? { ...o, text: r, done: true } : o && { ...o, done: true }));
  };

  const place = (how: "replace" | "below") => {
    if (!out) return;
    const { from, to: end } = out.range;
    if (how === "replace" && out.action !== "continue") {
      // Una resposta d'un sol paràgraf va dins de la línia (amb el seu format); si en té més, com a blocs.
      const json = editor.markdown?.parse(out.text);
      const blocks = json?.content ?? [];
      const sameBlock = editor.state.doc.resolve(from).parent === editor.state.doc.resolve(end).parent;
      if (sameBlock && blocks.length === 1 && blocks[0].type === "paragraph") editor.chain().focus().insertContentAt({ from, to: end }, blocks[0].content ?? []).run();
      else editor.chain().focus().insertContentAt({ from, to: end }, out.text, { contentType: "markdown" }).run();
    }
    else {
      // A sota del bloc on acaba el tros.
      const $e = editor.state.doc.resolve(Math.min(end, editor.state.doc.content.size));
      const after = $e.depth >= 1 ? $e.after(1) : end;
      editor.chain().focus().insertContentAt(after, out.text, { contentType: "markdown" }).run();
    }
    setOut(null);
  };

  return (
    <div className="aisec">
      <p className="hint">{sel.empty ? t("Selecciona el text que vols treballar. «Continua» escriu a partir del paràgraf on hi ha el cursor.") : t("Treballaràs amb {n} paraules seleccionades.", { n: editor.state.doc.textBetween(sel.from, sel.to, " ").split(/\s+/).filter(Boolean).length })}</p>
      <div className="aigrid">
        {WRITE_ACTIONS.filter(([a]) => a !== "translate").map(([a, l]) => (
          <button key={a} className="btn ghost" disabled={busy || (sel.empty && a !== "continue")} onClick={() => void go(a)}>
            {t(l)}
          </button>
        ))}
      </div>
      <div className="airow">
        <button className="btn ghost" disabled={busy || sel.empty} onClick={() => void go("translate")}>
          {t("Tradueix a")}
        </button>
        <select value={to} onChange={(e) => setTo(e.target.value)} aria-label={t("Idioma de la traducció")}>
          {LANGS_TO.map((l) => (
            <option key={l} value={l}>
              {t(l)}
            </option>
          ))}
        </select>
      </div>
      <form
        className="aiask"
        onSubmit={(e) => {
          e.preventDefault();
          if (instruction.trim()) void go("custom");
        }}
      >
        <textarea rows={2} value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder={t("O demana-li el que vulguis: «fes-ne una llista», «escriu una introducció sobre…»")} aria-label={t("Demana-li a la IA")} />
        <button className="btn" type="submit" disabled={busy || !instruction.trim()}>
          <Icon name="sparkle" /> {t("Demana")}
        </button>
      </form>
      {error && <p className="hint err">{error}</p>}
      {out && (
        <div className="aiout">
          <div className="aiout-text" aria-live="polite">
            {out.text || <span className="hint">{t("Escrivint…")}</span>}
          </div>
          {out.done && out.text ? (
            <div className="aiacts">
              {out.action !== "continue" && !editor.state.selection.empty && (
                <button className="btn" onClick={() => place("replace")}>
                  {t("Substitueix")}
                </button>
              )}
              <button className={out.action === "continue" || editor.state.selection.empty ? "btn" : "btn ghost"} onClick={() => place("below")}>
                {t("Insereix a sota")}
              </button>
              <button className="btn ghost" onClick={() => setOut(null)}>
                {t("Descarta")}
              </button>
            </div>
          ) : (
            !out.done && (
              <button className="linkbtn" onClick={() => ctrl.current?.abort()}>
                {t("Atura")}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- Disseny ---------- */

function Design({ editor, cfg, onPage, title }: { editor: TEditor; cfg: PageCfg; onPage: (c: PageCfg) => void; title: string }) {
  const [wish, setWish] = useState("");
  const [prop, setProp] = useState<{ cfg: PageCfg; explanation: string } | null>(null);
  const { busy, error, run } = useBusy();
  const showToast = useStore((s) => s.showToast);
  const setView = useStore((s) => s.setView);

  const go = async () => {
    const r = await run(() => designDocument({ title, outline: docOutline(editor.state.doc), sample: editor.getText().slice(0, 12000), current: cfg, wish: wish.trim() || undefined }));
    if (r) setProp(r);
  };
  return (
    <div className="aisec">
      <p className="hint">{t("La IA llegeix el títol, els apartats i un tros del text, i tria tipografies, mides, colors, marges, capçalera i peu.")}</p>
      <textarea rows={2} value={wish} onChange={(e) => setWish(e.target.value)} placeholder={t("Opcional: «sobri i elegant», «per a nens», «com un informe d'empresa»…")} aria-label={t("Com vols el disseny")} />
      <button className="btn aigo" disabled={busy} onClick={() => void go()}>
        <Icon name="sparkle" /> {busy ? t("Dissenyant…") : prop ? t("Proposa'n un altre") : t("Proposa un disseny")}
      </button>
      {error && <p className="hint err">{error}</p>}
      {prop && !busy && (
        <div className="aidesign">
          <p>{prop.explanation}</p>
          <ul>
            <li>
              {t("Text: {font}, {pt} pt, interlineat {lh}", { font: prop.cfg.font, pt: String(prop.cfg.pt).replace(".", ","), lh: String(prop.cfg.lh).replace(".", ",") })} <span className="sw" style={{ background: prop.cfg.color }} />
            </li>
            <li>
              {t("Títols: {font}", { font: prop.cfg.hfont })} <span className="sw" style={{ background: prop.cfg.hcolor }} />
              {prop.cfg.hnum ? t(", numerats") : ""}
            </li>
            <li>
              {t("Marges: {top} · {right} · {bottom} · {left} mm", { top: prop.cfg.m.t, right: prop.cfg.m.r, bottom: prop.cfg.m.b, left: prop.cfg.m.l })}
            </li>
            <li>{t("Capçalera: {h} · Peu: {f}", { h: prop.cfg.header || t("cap"), f: prop.cfg.footer || t("cap") })}</li>
          </ul>
          <div className="aiacts">
            <button
              className="btn"
              onClick={() => {
                const before = cfg;
                onPage(prop.cfg);
                setView("page");
                showToast(t("Disseny aplicat"), t("Desfés"), () => onPage(before));
              }}
            >
              {t("Aplica")}
            </button>
            <button className="btn ghost" onClick={() => setProp(null)}>
              {t("Descarta")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
