// Bloc de codi que, si és de llenguatge «mermaid», dibuixa el diagrama. Al fitxer és un bloc normal:
//   ```mermaid
//   flowchart TD
//     A --> B
//   ```
// Amb el cursor a dins es veu (i s'edita) el text; fora, només el diagrama, que és el que surt al PDF.
import CodeBlock from "@tiptap/extension-code-block";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { DIAGRAM_SAMPLES, renderDiagram } from "../lib/diagram";
import { t } from "../i18n";

export const isDiagramLang = (l: unknown) => typeof l === "string" && /^mermaid$/i.test(l.trim());

const editingKey = new PluginKey("diagramEditing");

export const DiagramCodeBlock = CodeBlock.extend({
  addProseMirrorPlugins() {
    return [
      ...(this.parent?.() ?? []),
      // El bloc on hi ha el cursor mostra el text (classe «editing»); la resta, només el diagrama.
      new Plugin({
        key: editingKey,
        props: {
          decorations: (state) => {
            const { $from } = state.selection;
            for (let d = $from.depth; d > 0; d--) {
              const n = $from.node(d);
              if (n.type.name === "codeBlock") {
                const pos = $from.before(d);
                return DecorationSet.create(state.doc, [Decoration.node(pos, pos + n.nodeSize, { class: "editing" })]);
              }
            }
            return null;
          },
        },
      }),
    ];
  },
  addNodeView() {
    return ({ node, editor, getPos }) => {
      let cur = node;
      const dom = document.createElement("div");
      dom.className = "cb-wrap";
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      pre.appendChild(code);
      const bar = document.createElement("div");
      bar.className = "cb-bar";
      bar.contentEditable = "false";
      const view = document.createElement("div");
      view.className = "cb-diagram";
      view.contentEditable = "false";
      dom.append(bar, pre, view);

      const placeCursor = () => {
        const pos = typeof getPos === "function" ? getPos() : null;
        if (pos == null) return;
        editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos + cur.nodeSize - 1)));
        editor.view.focus();
      };
      view.addEventListener("mousedown", (e) => {
        e.preventDefault();
        placeCursor();
      });

      const label = document.createElement("span");
      label.textContent = t("Diagrama");
      const pick = document.createElement("select");
      pick.setAttribute("aria-label", t("Exemple de diagrama"));
      pick.innerHTML = `<option value="">${t("Exemples…")}</option>` + DIAGRAM_SAMPLES().map((s) => `<option value="${s.id}">${s.label}</option>`).join("");
      pick.addEventListener("change", () => {
        const s = DIAGRAM_SAMPLES().find((x) => x.id === pick.value);
        pick.value = "";
        const pos = typeof getPos === "function" ? getPos() : null;
        if (!s || pos == null) return;
        if (cur.textContent.trim() && !confirm(t("Vols substituir el diagrama per l'exemple?"))) return;
        const n = editor.schema.nodes.codeBlock.create({ language: "mermaid" }, editor.schema.text(s.code));
        editor.view.dispatch(editor.state.tr.replaceWith(pos, pos + cur.nodeSize, n));
      });
      const help = document.createElement("a");
      help.textContent = t("Com s'escriu?");
      help.href = "https://mermaid.js.org/intro/syntax-reference.html";
      help.target = "_blank";
      help.rel = "noopener";
      bar.append(label, pick, help);

      let timer: number | undefined;
      let seq = 0;
      const draw = () => {
        const diagram = isDiagramLang(cur.attrs.language);
        dom.classList.toggle("is-diagram", diagram);
        if (!diagram) {
          view.replaceChildren();
          return;
        }
        clearTimeout(timer);
        const mine = ++seq;
        timer = window.setTimeout(async () => {
          const r = await renderDiagram(cur.textContent);
          if (mine !== seq) return;
          if ("svg" in r) {
            view.innerHTML = r.svg;
            view.classList.remove("err");
          } else {
            view.textContent = t("El diagrama té un error: {e}", { e: r.error });
            view.classList.add("err");
          }
          window.dispatchEvent(new Event("inkfold:media-loaded"));
        }, 250);
      };
      draw();

      return {
        dom,
        contentDOM: code,
        update: (n) => {
          if (n.type !== cur.type) return false;
          const changed = n.textContent !== cur.textContent || n.attrs.language !== cur.attrs.language;
          cur = n;
          if (changed) draw();
          return true;
        },
        ignoreMutation: (m) => !code.contains(m.target as globalThis.Node) && m.type !== "selection",
        destroy: () => clearTimeout(timer),
      };
    };
  },
});
