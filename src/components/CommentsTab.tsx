// Pestanya «Comentaris» del panell: tots els comentaris del document, per ordre. Un clic hi porta.
import type { Editor as TEditor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { commentsOf, removeComment } from "../editor/comment";
import { t } from "../i18n";
import { useStore } from "../store";

export function CommentsTab({ editor }: { editor: TEditor }) {
  const showToast = useStore((s) => s.showToast);
  const list = useEditorState({ editor, selector: ({ editor: e }) => (e ? commentsOf(e.state.doc) : []), equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b) }) ?? [];
  if (!list.length)
    return (
      <div className="ctab-empty">
        <p>{t("Encara no hi ha cap comentari.")}</p>
        <p className="hint">{t("Selecciona un tros de text i fes clic a la icona de comentari de la barra flotant (o prem ⌘⌥M). Els comentaris no surten al PDF ni a l'HTML; a Word, sí, com a comentaris de Word.")}</p>
      </div>
    );
  return (
    <div className="cmlist">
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
