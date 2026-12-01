import type { Editor } from "@tiptap/core";

/**
 * Posa el contingut d'un document que s'acaba d'obrir (o que s'ha recarregat) sense que entri a l'historial.
 * Si hi entrés, prémer Cmd+Z unes quantes vegades buidaria el document (o hi tornaria a posar el de l'anterior)
 * i el desat automàtic l'escriuria així al disc.
 */
export function loadContent(editor: Editor, content: string, markdown = true) {
  editor
    .chain()
    .command(({ tr }) => {
      tr.setMeta("addToHistory", false);
      return true;
    })
    .setContent(content, { emitUpdate: false, ...(markdown ? { contentType: "markdown" as const } : {}) })
    .run();
}
