// Color i ressaltat del text seleccionat. El mateix control surt a la barra flotant i a la pestanya Format.
import type { Editor as TEditor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { FONT_SIZES, HIGHLIGHTS, TEXT_COLORS } from "../editor/color";
import { ColorField, useRecentColors } from "./PagePanel";

export function useSelectionColors(editor: TEditor) {
  return useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      color: (e.getAttributes("textColor").color as string | undefined) ?? "",
      hl: (e.getAttributes("highlight").color as string | undefined) ?? "",
      size: Number(e.getAttributes("fontSize").size) || 1,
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
        <span className="plabel">Mida del text</span>
        <div className="seg sm fs-seg" role="group" aria-label="Mida del text seleccionat">
          {[[0.8, "Petita"], [1, "Normal"], ...FONT_SIZES.slice(1)].map(([v, l]) => (
            <button key={v} type="button" className={st.size === v ? "on" : ""} aria-pressed={st.size === v} title={`${l} (${Math.round(Number(v) * 100)} % de la lletra del document)`} onClick={() => c().focus().setFontSize(Number(v)).run()}>
              {l}
            </button>
          ))}
        </div>
        {!FONT_SIZES.some(([v]) => v === st.size) && st.size !== 1 && <span className="hint">Mida actual: {Math.round(st.size * 100)} % de la lletra del document.</span>}
      </div>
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
