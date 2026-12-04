// Canvis suggerits (control de canvis), en sintaxi CriticMarkup, llegible a qualsevol editor:
//   Això és {++text afegit++} i {--text esborrat--}.
// Venen sobretot d'un Word revisat (un tutor que hi ha fet canvis amb el control de canvis activat) i
// tornen a Word com a canvis de Word. Cadascun es pot acceptar o rebutjar.
import { Mark, type Editor, type MarkdownToken } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";

type RevToken = MarkdownToken & { tokens: MarkdownToken[]; author: string };

/** `{++…++}` amb, opcionalment, l'autor al davant: `{++[Laia] …++}` no; l'autor va a l'atribut i no es desa. */
function revMark(name: "insertion" | "deletion", open: string, close: string, tag: "ins" | "del") {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^${esc(open)}([\\s\\S]+?)${esc(close)}`);
  return Mark.create({
    name,
    inclusive: false,
    excludes: name === "insertion" ? "deletion" : "insertion",
    addAttributes() {
      return { author: { default: "" } };
    },
    parseHTML() {
      return [{ tag: `${tag}[data-rev]` }];
    },
    renderHTML({ mark }) {
      return [tag, { "data-rev": "", class: `rev-${tag}`, title: mark.attrs.author ? String(mark.attrs.author) : null }, 0];
    },
    markdownTokenizer: {
      name,
      level: "inline",
      start: (src: string) => src.indexOf(open),
      tokenize: (src: string, _t: MarkdownToken[], lexer: { inlineTokens: (s: string) => MarkdownToken[] }) => {
        const m = re.exec(src);
        if (!m || m[1].includes("\n\n")) return undefined;
        return { type: name, raw: m[0], author: "", tokens: lexer.inlineTokens(m[1]) } as never;
      },
    },
    parseMarkdown: (token, h) => h.applyMark(name, h.parseInline((token as RevToken).tokens || []), { author: (token as RevToken).author }),
    renderMarkdown: (node, h) => `${open}${h.renderChildren(node)}${close}`,
  });
}

export const Insertion = revMark("insertion", "{++", "++}", "ins");
export const Deletion = revMark("deletion", "{--", "--}", "del");

export type RevInfo = { kind: "insertion" | "deletion"; from: number; to: number; text: string; author: string };

/** Els canvis suggerits del document, en ordre (els trossos seguits del mateix tipus fan un sol canvi). */
export function revisionsOf(doc: PMNode): RevInfo[] {
  const out: RevInfo[] = [];
  doc.descendants((n, pos) => {
    if (!n.isText) return;
    for (const m of n.marks) {
      if (m.type.name !== "insertion" && m.type.name !== "deletion") continue;
      const kind = m.type.name as RevInfo["kind"];
      const last = out[out.length - 1];
      if (last && last.kind === kind && last.to === pos) {
        last.to = pos + n.nodeSize;
        last.text += n.text ?? "";
      } else out.push({ kind, from: pos, to: pos + n.nodeSize, text: n.text ?? "", author: String(m.attrs.author ?? "") });
    }
  });
  return out;
}

/** En treure un tros de text, també l'espai que quedaria repetit (o davant d'un signe de puntuació). */
function cutRange(doc: PMNode, from: number, to: number): [number, number] {
  const before = from > 0 ? doc.textBetween(from - 1, from, "\n", "\n") : "";
  const after = to < doc.content.size ? doc.textBetween(to, to + 1, "\n", "\n") : "";
  if (before === " " && (after === " " || /^[.,;:!?)»]$/.test(after))) return [from - 1, to];
  if (!before.trim() && after === " ") return [from, to + 1];
  return [from, to];
}

/** Accepta o rebutja un canvi. Acceptar una inserció o rebutjar un esborrat només treu la marca. */
export function resolveRevision(editor: Editor, r: RevInfo, accept: boolean) {
  const type = editor.schema.marks[r.kind];
  const keepText = (r.kind === "insertion") === accept;
  const tr = editor.state.tr;
  if (keepText) tr.removeMark(r.from, r.to, type);
  else tr.delete(...cutRange(tr.doc, r.from, r.to));
  editor.view.dispatch(tr);
}

/** Tots alhora (del final cap al començament, perquè les posicions no es moguin). */
export function resolveAll(editor: Editor, accept: boolean) {
  const list = revisionsOf(editor.state.doc).reverse();
  if (!list.length) return 0;
  const tr = editor.state.tr;
  for (const r of list) {
    const keepText = (r.kind === "insertion") === accept;
    if (keepText) tr.removeMark(r.from, r.to, editor.schema.marks[r.kind]);
    else tr.delete(...cutRange(tr.doc, r.from, r.to));
  }
  editor.view.dispatch(tr);
  return list.length;
}
