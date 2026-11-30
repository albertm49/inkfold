// Extensions dels quadres de text de les diapositives, i el pas de Markdown a HTML i a JSON
// per a les miniatures, el mode presentació, el PDF i el PowerPoint.
import { Editor, type AnyExtension, type JSONContent } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import { FontSize, Highlight, TextColor } from "./color";
import { AlignBlock, AlignedHeading, AlignedParagraph, TextAlign } from "./align";
import { cachedAsset, Image, isRemote } from "./media";

export const slideExtensions = (): AnyExtension[] => [
  StarterKit.configure({ underline: false, paragraph: false, heading: false, link: { openOnClick: false, autolink: true, defaultProtocol: "https" } }),
  AlignedParagraph,
  AlignedHeading.configure({ levels: [1, 2, 3] }),
  TextAlign,
  AlignBlock,
  FontSize,
  Image,
  TableKit.configure({ table: { resizable: false } }),
  TextColor,
  Highlight,
  Markdown,
];

let headless: Editor | null = null;
const htmlCache = new Map<string, string>();
const jsonCache = new Map<string, JSONContent>();

function ed() {
  if (!headless) headless = new Editor({ extensions: slideExtensions() });
  return headless;
}

export function mdToJson(md: string): JSONContent {
  const hit = jsonCache.get(md);
  if (hit) return hit;
  const e = ed();
  e.commands.setContent(md, { emitUpdate: false, contentType: "markdown" });
  const j = e.getJSON();
  if (jsonCache.size > 400) jsonCache.clear();
  jsonCache.set(md, j);
  return j;
}

/** HTML d'un tros de Markdown. Les imatges ja llegides surten amb les dades; les altres, amb `data-src`. */
export function mdToHtml(md: string): string {
  if (!md.trim()) return "";
  let html = htmlCache.get(md);
  if (html == null) {
    const e = ed();
    e.commands.setContent(md, { emitUpdate: false, contentType: "markdown" });
    html = e.getHTML();
    if (htmlCache.size > 400) htmlCache.clear();
    htmlCache.set(md, html);
  }
  return html.replace(/<img src="([^"]*)"/g, (m, src: string) => {
    const s = src.replace(/&amp;/g, "&");
    if (isRemote(s)) return m;
    const d = cachedAsset(s);
    return d ? `<img src="${d}" data-src="${src}"` : `<img data-src="${src}"`;
  });
}

/** Les imatges (src) que surten en un tros de Markdown. */
export function imagesOf(md: string): string[] {
  const out: string[] = [];
  const walk = (n: JSONContent) => {
    if (n.type === "image" && n.attrs?.src) out.push(String(n.attrs.src));
    n.content?.forEach(walk);
  };
  walk(mdToJson(md));
  return out;
}
