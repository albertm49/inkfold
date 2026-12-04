// Pestanya «Comentaris» del panell: tots els comentaris del document, per ordre. Un clic hi porta.
import type { Editor as TEditor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { commentsOf, removeComment } from "../editor/comment";
import { resolveAll, resolveRevision, revisionsOf } from "../editor/revision";
import { t } from "../i18n";
import { useStore } from "../store";

export function CommentsTab({ editor }: { editor: TEditor }) {
  const showToast = useStore((s) => s.showToast);
  const list = useEditorState({ editor, selector: ({ editor: e }) => (e ? commentsOf(e.state.doc) : []), equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b) }) ?? [];
  const revs = useEditorState({ editor, selector: ({ editor: e }) => (e ? revisionsOf(e.state.doc) : []), equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b) }) ?? [];
  const revBox = revs.length > 0 && (
    <div className="revbox">
      <div className="revhead">
        <b>{revs.length === 1 ? t("1 canvi suggerit") : t("{n} canvis suggerits", { n: revs.length })}</b>
        <button className="linkbtn" onClick={() => (resolveAll(editor, true), showToast(t("Canvis acceptats"), t("Desfés"), () => editor.commands.undo()))}>
          {t("Accepta'ls tots")}
        </button>
        <button className="linkbtn" onClick={() => (resolveAll(editor, false), showToast(t("Canvis rebutjats"), t("Desfés"), () => editor.commands.undo()))}>
          {t("Rebutja'ls tots")}
        </button>
      </div>
      {revs.map((r) => (
        <div key={`${r.kind}${r.from}`} className={`revitem ${r.kind}`}>
          <button className="cmgo" onClick={() => editor.chain().focus().setTextSelection({ from: r.from, to: r.to }).scrollIntoView().run()}>
            <span className="revkind">{r.kind === "insertion" ? t("Afegit") : t("Esborrat")}{r.author ? ` · ${r.author}` : ""}</span>
            {r.kind === "insertion" ? <ins>{r.text.length > 90 ? r.text.slice(0, 88) + "…" : r.text}</ins> : <del>{r.text.length > 90 ? r.text.slice(0, 88) + "…" : r.text}</del>}
          </button>
          <span className="revacts">
            <button className="btn" onClick={() => resolveRevision(editor, r, true)}>
              {t("Accepta")}
            </button>
            <button className="btn ghost" onClick={() => resolveRevision(editor, r, false)}>
              {t("Rebutja")}
            </button>
          </span>
        </div>
      ))}
    </div>
  );
  if (!list.length && revBox)
    return <div className="cmlist">{revBox}</div>;
  if (!list.length)
    return (
      <div className="ctab-empty">
        <p>{t("Encara no hi ha cap comentari.")}</p>
        <p className="hint">{t("Selecciona un tros de text i fes clic a la icona de comentari de la barra flotant (o prem ⌘⌥M). Els comentaris no surten al PDF ni a l'HTML; a Word, sí, com a comentaris de Word.")}</p>
      </div>
    );
  return (
    <div className="cmlist">
      {revBox}
      {list.map((c) => (
        <div key={c.id} className="cmitem">
          <button
            className="cmgo"
            onClick={() => {
              editor.chain().focus().setTextSelection({ from: c.from, to: c.to }).scrollIntoView().run();
              window.dispatchEvent(new CustomEvent("inkfold:open-comment", { detail: { id: c.id } }));
            }}
          >
            <q>{c.quote.length > 80 ? c.quote.slice(0, 78).trimEnd() + "…" : c.quote}</q>
            <span>{c.text || <i>{t("Comentari buit")}</i>}</span>
          </button>
          <button
            className="linkbtn"
            onClick={() => {
              if (removeComment(editor, c.id)) showToast(t("Comentari resolt"), t("Desfés"), () => editor.commands.undo());
            }}
          >
            {t("Resol")}
          </button>
        </div>
      ))}
    </div>
  );
}
