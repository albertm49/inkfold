// Importar documents de Word (.docx). El .docx es converteix en un document d'Inkfold (Markdown):
// mammoth en treu l'HTML (títols, paràgrafs, negreta i cursiva, llistes, taules, enllaços, imatges i
// notes al peu) i turndown el passa a Markdown, amb unes regles pròpies per a les taules i les notes.
// L'original no es toca: el .md es crea al costat.
import mammoth from "mammoth";
import TurndownService from "turndown";

export type DocxImage = { name: string; data: string; mime: string };
export type DocxImport = {
  /** Markdown del cos; les imatges hi surten com a `inkfold-img:N` fins que es desen. */
  markdown: string;
  /** Títol (de l'estil «Títol» de Word), si n'hi ha. */
  title: string | null;
  images: DocxImage[];
  warnings: string[];
};

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/svg+xml": "svg", "image/bmp": "bmp", "image/tiff": "tif", "image/x-emf": "emf", "image/x-wmf": "wmf" };

const cellText = (s: string) => s.replace(/\n+/g, " ").replace(/\|/g, "\\|").trim();

export function htmlToMarkdown(html: string): { markdown: string; title: string | null } {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const body = doc.body;

  // El títol del document (estil «Títol» de Word) va al títol d'Inkfold, no dins del text.
  let title: string | null = null;
  const t = body.querySelector("h1.doc-title");
  if (t) {
    title = t.textContent?.trim() || null;
    t.remove();
  }

  // Notes al peu i notes finals: mammoth les posa en una llista al final, amb un enllaç de tornada.
  const notes = new Map<string, string>();
  const td = makeTurndown();
  for (const li of [...body.querySelectorAll<HTMLElement>('li[id^="footnote-"], li[id^="endnote-"]')]) {
    li.querySelectorAll('a[href^="#footnote-ref-"], a[href^="#endnote-ref-"]').forEach((a) => a.remove());
    notes.set(li.id, td.turndown(li.innerHTML).replace(/\s*\n+\s*/g, " ").trim());
    const ol = li.parentElement;
    li.remove();
    if (ol && !ol.children.length) ol.remove();
  }
  const ids = [...notes.keys()];
  // Les crides: «[^1]», amb el número segons l'ordre de les notes.
  for (const a of [...body.querySelectorAll<HTMLAnchorElement>('a[href^="#footnote-"], a[href^="#endnote-"]')]) {
    const id = a.getAttribute("href")!.slice(1);
    const n = ids.indexOf(id) + 1;
    const ref = doc.createTextNode(n > 0 ? `INKFOLDFNREF${n}END` : "");
    const sup = a.closest("sup");
    (sup ?? a).replaceWith(ref);
  }

  // Índex de Word: paràgrafs seguits que només tenen un enllaç intern («Introducció 1»). Es canvia pel
  // bloc d'índex d'Inkfold, que es fa sol amb els títols (i el títol «Índex» de sobre ja no cal).
  const onlyAnchor = (el: Element | null) =>
    !!el && el.tagName === "P" && el.children.length === 1 && el.firstElementChild!.tagName === "A" && (el.firstElementChild!.getAttribute("href") || "").startsWith("#") && el.textContent!.trim() === el.firstElementChild!.textContent!.trim();
  for (const p of [...body.querySelectorAll("p")]) {
    if (!p.isConnected || !onlyAnchor(p) || !onlyAnchor(p.nextElementSibling)) continue;
    const run: Element[] = [p];
    while (onlyAnchor(run[run.length - 1].nextElementSibling)) run.push(run[run.length - 1].nextElementSibling!);
    const prev = p.previousElementSibling;
    if (prev && /^(índex|index|contents|table of contents|contenido|índice|sumari|sumario)$/i.test(prev.textContent?.trim() || "")) prev.remove();
    const marker = doc.createElement("p");
    marker.textContent = "INKFOLDTOCMARKER";
    p.before(marker);
    run.forEach((x) => x.remove());
  }
  // Els altres enllaços interns (a marcadors de Word) no porten enlloc fora de Word: es queda el text.
  for (const a of [...body.querySelectorAll('a[href^="#"]')]) if (!/^#(footnote|endnote)/.test(a.getAttribute("href")!)) a.replaceWith(...a.childNodes);
  // Els marcadors buits de Word (<a id="_Toc…"></a>) tampoc.
  for (const a of [...body.querySelectorAll("a[id]:not([href])")]) a.replaceWith(...a.childNodes);

  let md = td.turndown(body.innerHTML);
  md = md.replace(/^INKFOLDTOCMARKER$/m, "::: toc\n:::");
  md = md.replace(/INKFOLDFNREF(\d+)END/g, "[^$1]");
  // Massa línies buides seguides (paràgrafs buits de Word).
  md = md.replace(/\n{3,}/g, "\n\n").trim();
  if (ids.length) md += "\n\n" + ids.map((id, i) => `[^${i + 1}]: ${notes.get(id) || " "}`).join("\n");
  return { markdown: md + "\n", title };
}

function makeTurndown() {
  const td = new TurndownService({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced", emDelimiter: "*", strongDelimiter: "**", hr: "---" });
  // Taules: Markdown de GitHub, amb la primera fila com a capçalera (Word no sempre la marca).
  td.addRule("table", {
    filter: "table",
    replacement: (_c, node) => {
      const rows = [...(node as HTMLElement).querySelectorAll("tr")].filter((r) => r.closest("table") === node);
      if (!rows.length) return "";
      const cells = rows.map((r) => [...r.children].filter((c) => c.tagName === "TD" || c.tagName === "TH").map((c) => cellText(td.turndown((c as HTMLElement).innerHTML))));
      const n = Math.max(...cells.map((r) => r.length), 1);
      const line = (r: string[]) => `| ${Array.from({ length: n }, (_, i) => r[i] || " ").join(" | ")} |`;
      return `\n\n${line(cells[0])}\n| ${Array.from({ length: n }, () => "---").join(" | ")} |\n${cells.slice(1).map(line).join("\n")}\n\n`;
    },
  });
  // Subratllat i ratllat: el subratllat no és Markdown; es deixa el text. El ratllat, amb ~~.
  // Llistes: un sol espai després del guió o del número.
  td.addRule("li", {
    filter: "li",
    replacement: (content, node, opts) => {
      const parent = node.parentNode as HTMLElement;
      let prefix = `${opts.bulletListMarker} `;
      if (parent.nodeName === "OL") {
        const start = parseInt(parent.getAttribute("start") || "1", 10);
        prefix = `${start + [...parent.children].indexOf(node as HTMLElement)}. `;
      }
      const body = content.replace(/^\n+/, "").replace(/\n+$/, "\n").replace(/\n/gm, `\n${" ".repeat(prefix.length)}`);
      return prefix + body + (node.nextSibling && !/\n$/.test(body) ? "\n" : "");
    },
  });
  td.addRule("strike", { filter: ["s", "del"], replacement: (c) => (c.trim() ? `~~${c}~~` : c) });
  // Imatges: la ruta definitiva es posa quan s'han desat.
  td.addRule("img", {
    filter: "img",
    replacement: (_c, node) => {
      const el = node as HTMLImageElement;
      const alt = (el.getAttribute("alt") || "").replace(/[[\]\\\n]/g, " ").trim();
      return `\n\n![${alt}](${el.getAttribute("src") || ""})\n\n`;
    },
  });
  return td;
}

/** Converteix un .docx (bytes) en Markdown, amb les imatges a part. */
export async function docxToMarkdown(buf: ArrayBuffer): Promise<DocxImport> {
  const images: DocxImage[] = [];
  const result = await mammoth.convertToHtml(
    // Al navegador (l'app) mammoth llegeix `arrayBuffer`; a Node (les proves), `buffer`.
    { arrayBuffer: buf, buffer: buf } as unknown as { arrayBuffer: ArrayBuffer },
    {
      styleMap: ["p[style-name='Title'] => h1.doc-title:fresh", "p[style-name='Títol'] => h1.doc-title:fresh", "p[style-name='Subtitle'] => h2:fresh", "p[style-name='Quote'] => blockquote > p:fresh", "p[style-name='Intense Quote'] => blockquote > p:fresh", "r[style-name='Strong'] => strong"],
      convertImage: mammoth.images.imgElement(async (img) => {
        const data = await img.read("base64");
        const mime = img.contentType || "image/png";
        const n = images.length + 1;
        images.push({ name: `imatge-${n}.${EXT[mime] ?? "png"}`, data, mime });
        return { src: `inkfold-img:${n}` };
      }),
    },
  );
  const { markdown, title } = htmlToMarkdown(result.value);
  const warnings = result.messages.filter((m) => m.type === "warning").map((m) => m.message);
  return { markdown, title, images, warnings };
}

/** Posa les rutes reals de les imatges desades (`paths[i]` per a la imatge i+1). */
export function placeImages(md: string, paths: string[]) {
  return md.replace(/inkfold-img:(\d+)/g, (m, n) => {
    const p = paths[+n - 1];
    return p ? p.replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29") : m;
  });
}
