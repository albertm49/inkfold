// Corrector mentre escrius: subratlla (decoracions, sense tocar el text) els errors que troba
// LanguageTool. Només es revisen els paràgrafs que canvien, uns instants després de deixar d'escriure,
// i agrupats en una sola petició. Un clic a una paraula subratllada obre les propostes (ho fa l'editor).
import { Extension, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { ignoredWords, isSpelling, ltCheck, LtError, type LtLang, type LtMatch } from "../lib/langtool";

export type SpellHit = { from: number; to: number; match: LtMatch };

type St = { decos: DecorationSet; hits: SpellHit[] };
const key = new PluginKey<St>("spellcheck");

let enabled = false;
let lang: LtLang = "ca-ES";
/** Paràgrafs ja revisats: text → errors (en posicions relatives al text). Així no es torna a enviar el mateix. */
const cache = new Map<string, LtMatch[]>();
let onError: ((e: LtError) => void) | null = null;

/** Text d'un paràgraf i, per a cada caràcter, la posició del document on és. Els nodes en línia (cites,
 *  notes, enllaços) compten com un espai, perquè la frase continuï sent llegible per al corrector. */
function blockText(node: PMNode, start: number): { text: string; map: number[] } {
  let text = "";
  const map: number[] = [];
  node.forEach((child, off) => {
    const pos = start + off;
    if (child.isText) {
      const t = child.text ?? "";
      for (let i = 0; i < t.length; i++) map.push(pos + i);
      text += t;
    } else {
      map.push(pos);
      text += child.type.name === "hardBreak" ? "\n" : " ";
    }
  });
  map.push(start + node.content.size);
  return { text, map };
}

/** Paràgrafs i títols del document (també dins de llistes, cites i taules), sense el codi. */
function blocks(doc: PMNode) {
  const out: { pos: number; node: PMNode }[] = [];
  doc.descendants((n, pos) => {
    if (n.type.name === "codeBlock") return false;
    if (n.isTextblock) {
      if (n.textContent.trim().length > 1) out.push({ pos: pos + 1, node: n });
      return false;
    }
    return true;
  });
  return out;
}

function build(state: EditorState): St {
  if (!enabled) return { decos: DecorationSet.empty, hits: [] };
  const ign = ignoredWords();
  const hits: SpellHit[] = [];
  for (const b of blocks(state.doc)) {
    const { text, map } = blockText(b.node, b.pos);
    const ms = cache.get(`${lang}\u0000${text}`);
    if (!ms) continue;
    for (const m of ms) {
      const word = text.slice(m.offset, m.offset + m.length);
      if (ign.has(word)) continue;
      const from = map[m.offset];
      const to = map[m.offset + m.length - 1] + 1;
      if (from == null || to == null || to <= from) continue;
      hits.push({ from, to, match: m });
    }
  }
  const decos = hits.map((h) => Decoration.inline(h.from, h.to, { class: isSpelling(h.match) ? "sp-err" : "sp-gram", "data-sp": h.match.shortMessage || h.match.message }));
  return { decos: DecorationSet.create(state.doc, decos), hits };
}

let timer: ReturnType<typeof setTimeout> | undefined;
let ctrl: AbortController | null = null;
let pausedUntil = 0;

/** Revisa els paràgrafs que encara no són a la memòria (com a molt ~18 KB per petició). */
async function checkPending(editor: Editor) {
  if (!enabled || editor.isDestroyed || Date.now() < pausedUntil) return;
  const pending: string[] = [];
  let size = 0;
  for (const b of blocks(editor.state.doc)) {
    const { text } = blockText(b.node, b.pos);
    const k = `${lang}\u0000${text}`;
    if (cache.has(k) || pending.includes(text)) continue;
    if (size + text.length > 18000 && pending.length) break;
    pending.push(text);
    size += text.length + 2;
  }
  if (!pending.length) return;
  ctrl?.abort();
  ctrl = new AbortController();
  const joined = pending.join("\n\n");
  try {
    const ms = await ltCheck(joined, lang, ctrl.signal);
    // Cada error torna al seu paràgraf.
    let start = 0;
    for (const t of pending) {
      const end = start + t.length;
      cache.set(
        `${lang}\u0000${t}`,
        ms.filter((m) => m.offset >= start && m.offset + m.length <= end).map((m) => ({ ...m, offset: m.offset - start })),
      );
      start = end + 2;
    }
    if (cache.size > 3000) for (const k of [...cache.keys()].slice(0, 1000)) cache.delete(k);
    refresh(editor);
    // Si en queden (document llarg), la resta d'aquí a una mica, per no passar del límit del servei.
    if (blocks(editor.state.doc).some((b) => !cache.has(`${lang}\u0000${blockText(b.node, b.pos).text}`))) {
      clearTimeout(timer);
      timer = setTimeout(() => void checkPending(editor), 3500);
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return;
    if (e instanceof LtError) {
      if (e.kind === "rate") pausedUntil = Date.now() + 60_000;
      onError?.(e);
    }
  }
}

function refresh(editor: Editor) {
  if (editor.isDestroyed) return;
  editor.view.dispatch(editor.state.tr.setMeta(key, true).setMeta("addToHistory", false));
}

/** L'editor hi passa si està activat, l'idioma i què fer si hi ha un error del servei. */
export function setSpellcheck(editor: Editor | null, o: { on: boolean; lang: LtLang; onError?: (e: LtError) => void }) {
  enabled = o.on;
  lang = o.lang;
  onError = o.onError ?? null;
  if (!editor || editor.isDestroyed) return;
  refresh(editor);
  clearTimeout(timer);
  if (enabled) timer = setTimeout(() => void checkPending(editor), 300);
}

/** Torna a pintar els subratllats (per exemple, després d'ignorar una paraula). */
export function refreshSpellcheck(editor: Editor | null) {
  if (editor) refresh(editor);
}

/** L'error que hi ha en una posició del document, si n'hi ha. */
export function spellHitAt(state: EditorState, pos: number): SpellHit | null {
  return key.getState(state)?.hits.find((h) => pos >= h.from && pos <= h.to) ?? null;
}

export const Spellcheck = Extension.create({
  name: "spellcheck",
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin<St>({
        key,
        state: {
          init: (_c, st) => build(st),
          apply: (tr, old, _o, st) => {
            if (tr.docChanged) {
              // Mentre s'escriu, els subratllats es mouen amb el text; la revisió nova arriba en parar.
              clearTimeout(timer);
              if (enabled) timer = setTimeout(() => void checkPending(editor), 1200);
              return { decos: old.decos.map(tr.mapping, tr.doc), hits: old.hits.map((h) => ({ ...h, from: tr.mapping.map(h.from), to: tr.mapping.map(h.to, -1) })).filter((h) => h.to > h.from) };
            }
            return tr.getMeta(key) ? build(st) : old;
          },
        },
        props: {
          decorations: (st) => key.getState(st)?.decos,
          handleClick: (view, pos, e) => {
            if (!enabled || e.button !== 0 || e.metaKey || e.ctrlKey) return false;
            const h = spellHitAt(view.state, pos);
            if (!h) return false;
            window.dispatchEvent(new CustomEvent("inkfold:spell", { detail: { hit: h, x: e.clientX, y: e.clientY } }));
            return false;
          },
        },
      }),
    ];
  },
});
