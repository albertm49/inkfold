// Escriure o editar una equació: LaTeX amb vista prèvia en directe, botons per als símbols més habituals
// (no cal saber LaTeX) i, amb una clau d'IA, «descriu-la amb paraules» i la IA l'escriu.
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { freeEqLabel, katexReady, loadKatex, renderMath } from "../editor/math";
import { writeText } from "../lib/ai";
import { useStore } from "../store";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";

export type MathEdit = { pos: number | null; display: boolean };

/** [el que s'insereix, com es veu al botó]. «‸» marca on queda el cursor. */
const PALETTE: [string, string][][] = [
  [
    ["\\frac{‸}{}", "\\frac{a}{b}"],
    ["^{‸}", "x^{n}"],
    ["_{‸}", "x_{i}"],
    ["\\sqrt{‸}", "\\sqrt{x}"],
    ["\\sqrt[3]{‸}", "\\sqrt[n]{x}"],
    ["\\sum_{i=1}^{n} ‸", "\\sum"],
    ["\\prod_{i=1}^{n} ‸", "\\prod"],
    ["\\int_{a}^{b} ‸ \\, dx", "\\int"],
    ["\\lim_{x \\to ‸}", "\\lim"],
    ["\\left( ‸ \\right)", "(\\,)"],
    ["\\begin{pmatrix} ‸ & \\\\ & \\end{pmatrix}", "\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}"],
    ["\\text{‸}", "\\text{abc}"],
  ],
  [
    ["\\alpha", "\\alpha"],
    ["\\beta", "\\beta"],
    ["\\gamma", "\\gamma"],
    ["\\delta", "\\delta"],
    ["\\epsilon", "\\epsilon"],
    ["\\theta", "\\theta"],
    ["\\lambda", "\\lambda"],
    ["\\mu", "\\mu"],
    ["\\pi", "\\pi"],
    ["\\sigma", "\\sigma"],
    ["\\omega", "\\omega"],
    ["\\Delta", "\\Delta"],
    ["\\Sigma", "\\Sigma"],
    ["\\Omega", "\\Omega"],
  ],
  [
    ["\\leq", "\\leq"],
    ["\\geq", "\\geq"],
    ["\\neq", "\\neq"],
    ["\\approx", "\\approx"],
    ["\\pm", "\\pm"],
    ["\\times", "\\times"],
    ["\\cdot", "\\cdot"],
    ["\\div", "\\div"],
    ["\\infty", "\\infty"],
    ["\\to", "\\to"],
    ["\\Rightarrow", "\\Rightarrow"],
    ["\\in", "\\in"],
    ["\\partial", "\\partial"],
    ["\\nabla", "\\nabla"],
    ["\\bar{‸}", "\\bar{x}"],
    ["\\hat{‸}", "\\hat{x}"],
  ],
];

function Tex({ src }: { src: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [, ready] = useState(!!katexReady());
  useEffect(() => {
    if (!katexReady()) void loadKatex().then(() => ready(true));
  }, []);
  useEffect(() => {
    if (ref.current) renderMath(ref.current, src, false);
  });
  return <span ref={ref} aria-hidden="true" />;
}

export function MathDialog({ edit, onClose }: { edit: MathEdit; onClose: () => void }) {
  const editor = useStore((s) => s.editor);
  const node = edit.pos != null ? editor?.state.doc.nodeAt(edit.pos) : null;
  const isMath = node?.type.name === "mathBlock" || node?.type.name === "mathInline";
  const [latex, setLatex] = useState<string>(isMath ? String(node!.attrs.latex) : "");
  const [display, setDisplay] = useState(isMath ? node!.type.name === "mathBlock" : edit.display);
  const [numbered, setNumbered] = useState(isMath ? !!node!.attrs.label : true);
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const ta = useRef<HTMLTextAreaElement>(null);
  const preview = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (preview.current) renderMath(preview.current, latex, display);
  }, [latex, display]);

  const insertAt = (snippet: string) => {
    const el = ta.current;
    const a = el?.selectionStart ?? latex.length;
    const b = el?.selectionEnd ?? latex.length;
    const sel = latex.slice(a, b);
    const caret = snippet.indexOf("‸");
    const text = snippet.replace("‸", sel);
    const next = latex.slice(0, a) + text + latex.slice(b);
    setLatex(next);
    const at = a + (caret >= 0 ? caret + sel.length : text.length);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at, at);
    });
  };

  const fromWords = async () => {
    if (!words.trim()) return;
    setBusy(true);
    setErr("");
    try {
      const out = await writeText({
        action: "custom",
        text: words,
        context: "",
        instruction:
          "Convert the description of a mathematical expression in <text> into LaTeX math (KaTeX-compatible). Reply with the LaTeX only: no dollar signs, no code fences, no explanation.",
      });
      setLatex(
        out
          .replace(/^```\w*\n?|```$/g, "")
          .replace(/^\$+|\$+$/g, "")
          .replace(/^\\\[|\\\]$/g, "")
          .trim(),
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (!editor) return onClose();
    const src = latex.trim();
    const { state } = editor;
    const type = display ? state.schema.nodes.mathBlock : state.schema.nodes.mathInline;
    const keepLabel = isMath && node!.type.name === "mathBlock" && node!.attrs.label;
    const attrs = display ? { latex: src, label: numbered ? keepLabel || freeEqLabel(state.doc) : "" } : { latex: src };
    if (isMath && edit.pos != null) {
      if (!src) {
        editor.chain().focus().deleteRange({ from: edit.pos, to: edit.pos + node!.nodeSize }).run();
      } else if (node!.type === type) {
        editor.view.dispatch(state.tr.setNodeMarkup(edit.pos, undefined, attrs));
        editor.commands.focus();
      } else {
        editor.chain().focus().deleteRange({ from: edit.pos, to: edit.pos + node!.nodeSize }).insertContentAt(edit.pos, { type: type.name, attrs }).run();
      }
    } else if (src) {
      editor.chain().focus().insertContent(display ? [{ type: type.name, attrs }, { type: "paragraph" }] : [{ type: type.name, attrs }, { type: "text", text: " " }]).run();
    }
    onClose();
  };

  const remove = () => {
    if (editor && isMath && edit.pos != null) editor.chain().focus().deleteRange({ from: edit.pos, to: edit.pos + node!.nodeSize }).run();
    onClose();
  };

  return (
    <Dialog className="modal math-dlg" labelledBy="mathTitle" onClose={onClose}>
      <button className="xbtn" title={t("Tanca")} aria-label={t("Tanca")} onClick={onClose}>
        <Icon name="x" />
      </button>
      <h2 id="mathTitle">{isMath ? t("Edita l'equació") : t("Equació nova")}</h2>
      <div className="vseg math-mode" role="group" aria-label={t("On va l'equació")}>
        <button className={display ? "on" : ""} aria-pressed={display} onClick={() => setDisplay(true)}>
          {t("Destacada")}
        </button>
        <button className={!display ? "on" : ""} aria-pressed={!display} onClick={() => setDisplay(false)}>
          {t("Dins del text")}
        </button>
      </div>
      <div className="math-preview" ref={preview} aria-live="polite" />
      <textarea
        ref={ta}
        className="math-src"
        autoFocus
        rows={3}
        spellCheck={false}
        value={latex}
        placeholder={t("Escriu en LaTeX, per exemple: E = mc^2   o fes servir els botons")}
        aria-label={t("Equació en LaTeX")}
        onChange={(e) => setLatex(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            save();
          }
        }}
      />
      <div className="math-pal">
        {PALETTE.map((row, i) => (
          <div key={i} className="math-pal-row">
            {row.map(([ins, look]) => (
              <button key={ins} type="button" title={ins.replace("‸", "")} aria-label={ins.replace("‸", "")} onClick={() => insertAt(ins)}>
                <Tex src={look} />
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="math-ai">
        <Icon name="sparkle" />
        <input
          value={words}
          onChange={(e) => setWords(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void fromWords()}
          placeholder={t("O descriu-la amb paraules: «arrel quadrada de x al quadrat més 1»")}
          aria-label={t("Descriu l'equació amb paraules")}
        />
        <button className="btn ghost sm" disabled={busy || !words.trim()} onClick={() => void fromWords()}>
          {busy ? t("Escrivint…") : t("Escriu-la")}
        </button>
      </div>
      {err && <p className="hint error">{err}</p>}
      <div className="math-foot">
        {display && (
          <label className="chk">
            <input type="checkbox" checked={numbered} onChange={(e) => setNumbered(e.target.checked)} /> {t("Numerada, per poder-hi fer referència")}
          </label>
        )}
        <span className="grow" />
        {isMath && (
          <button className="btn ghost danger" onClick={remove}>
            {t("Elimina")}
          </button>
        )}
        <button className="btn ghost" onClick={onClose}>
          {t("Cancel·la")}
        </button>
        <button className="btn" onClick={save}>
          {isMath ? t("Desa") : t("Insereix")}
        </button>
      </div>
    </Dialog>
  );
}
