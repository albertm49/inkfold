// Etiquetes dins del text: `#idea` es pinta com una etiqueta i, amb ⌘-clic (Ctrl a Windows), obre el panell
// d'etiquetes amb els documents que la fan servir. Al fitxer és text normal: compatible amb Obsidian.
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";
import { useStore } from "../store";
import { t } from "../i18n";

/** Les mateixes regles que el Rust (`extract_tags`): després d'un espai o a l'inici, comença per una lletra,
 *  i no és un color (`#fff`, `#a1b2c3`). */
export const TAG_RE = /(^|[\s(])#(\p{L}[\p{L}\p{N}_/-]*)/gu;
export const isHexLike = (s: string) => /^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s);

export function findTags(text: string): { from: number; to: number; tag: string }[] {
  const out: { from: number; to: number; tag: string }[] = [];
  for (const m of text.matchAll(TAG_RE)) {
    const tag = m[2].replace(/[-/]+$/, "");
    if (isHexLike(tag)) continue;
    const from = (m.index ?? 0) + m[1].length;
    out.push({ from, to: from + 1 + tag.length, tag });
  }
  return out;
}

function decorate(doc: PMNode) {
  const decos: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.spec.code) return false;
    if (!node.isTextblock) return true;
    // El text del bloc sencer (les etiquetes poden quedar partides entre marques: negreta, color…).
    let text = "";
    const map: number[] = [];
    node.forEach((child, off) => {
      if (child.isText && !child.marks.some((m) => m.type.spec.code || m.type.name === "link")) {
        for (let i = 0; i < child.text!.length; i++) map.push(pos + 1 + off + i);
        text += child.text;
      } else {
        // Un salt que no és text (imatge, nota…) o codi trenca l'etiqueta.
        map.push(-1);
        text += " ";
      }
    });
    for (const f of findTags(text)) {
      const a = map[f.from];
      const b = map[f.to - 1];
      if (a < 0 || b < 0) continue;
      decos.push(Decoration.inline(a, b + 1, { class: "md-tag", "data-tag": f.tag, title: t("⌘-clic: documents amb #{tag}", { tag: f.tag }) }));
    }
    return false;
  });
  return DecorationSet.create(doc, decos);
}

const key = new PluginKey<DecorationSet>("tags");

export const Tag = Extension.create({
  name: "inlineTag",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: (_c, s) => decorate(s.doc),
          apply: (tr, old) => (tr.docChanged ? decorate(tr.doc) : old),
        },
        props: {
          decorations: (s) => key.getState(s),
          handleDOMEvents: {
            click: (_v, e) => {
              const el = (e.target as HTMLElement).closest?.(".md-tag") as HTMLElement | null;
              if (!el || !(e.metaKey || e.ctrlKey)) return false;
              e.preventDefault();
              useStore.setState({ mode: "tags", tagSel: el.dataset.tag ?? null });
              return true;
            },
          },
        },
      }),
    ];
  },
});
