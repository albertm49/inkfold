// Color i ressaltat del text seleccionat. El mateix control surt a la barra flotant i a la pestanya Format.
import type { Editor as TEditor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { HIGHLIGHTS, TEXT_COLORS } from "../editor/color";
import { ColorField, useRecentColors } from "./PagePanel";

export function useSelectionColors(editor: TEditor) {
  return useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      color: (e.getAttributes("textColor").color as string | undefined) ?? "",
      hl: (e.getAttributes("highlight").color as string | undefined) ?? "",
    }),
  });
}

export function SelectionColors({ editor }: { editor: TEditor }) {
  const st = useSelectionColors(editor);
  const [recent, addRecent] = useRecentColors();
  // Sense focus(): així el camp hexadecimal no perd el cursor mentre escrius.
  const c = () => editor.chain();
  return (
    <>
      <div className="pgroup">
        <div className="cp-head">
          <span className="plabel">Color del text</span>
          {st.color && (
            <button type="button" className="linkbtn" onClick={() => c().unsetTextColor().run()}>
              Treu el color
            </button>
          )}
        </div>
        <ColorField label="Color del text" value={st.color} swatches={TEXT_COLORS} recent={recent} onPick={(v) => c().setTextColor(v).run()} onRecent={addRecent} />
      </div>
      <div className="pgroup">
        <div className="cp-head">
          <span className="plabel">Ressaltat</span>
          {st.hl && (
            <button type="button" className="linkbtn" onClick={() => c().unsetHighlight().run()}>
              Treu el ressaltat
            </button>
          )}
        </div>
        <ColorField label="Ressaltat" value={st.hl} swatches={HIGHLIGHTS} recent={recent} onPick={(v) => c().setHighlight(v).run()} onRecent={addRecent} />
      </div>
    </>
  );
}
