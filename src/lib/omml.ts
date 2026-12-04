// MathML (el que dona KaTeX) → OMML, el format d'equacions de Word. Així les equacions arriben a Word com a
// equacions editables, no com a imatges. Cobreix el que fa servir un treball acadèmic: fraccions, arrels,
// índexs, sumatoris i integrals, límits, accents, parèntesis que s'estiren i matrius.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const NARY = new Set(["∑", "∏", "∐", "∫", "∬", "∭", "∮", "⋃", "⋂", "⋁", "⋀", "⨁", "⨂"]);

const kids = (el: Element) => [...el.children];
const tag = (el: Element) => el.localName.toLowerCase();

function run(text: string, plain: boolean) {
  if (!text) return "";
  return `<m:r>${plain ? '<m:rPr><m:sty m:val="p"/></m:rPr>' : ""}<m:t xml:space="preserve">${esc(text)}</m:t></m:r>`;
}

/** El caràcter d'un operador gran (∑, ∫…) si l'element n'és un. */
function naryChar(el: Element | undefined): string | null {
  if (!el) return null;
  const t = tag(el);
  if (t === "mo") {
    const c = el.textContent?.trim() ?? "";
    return NARY.has(c) ? c : null;
  }
  if (t === "mrow" && el.children.length === 1) return naryChar(el.children[0]);
  return null;
}

/** Converteix una seqüència d'elements germans (un mrow). Els operadors grans s'emporten el següent element. */
function seq(list: Element[]): string {
  // \left( … \right): KaTeX hi posa els dos parèntesis com a primer i últim element amb fence="true".
  const isFence = (x: Element | undefined) => !!x && tag(x) === "mo" && x.getAttribute("fence") === "true";
  if (list.length >= 2 && isFence(list[0]) && isFence(list[list.length - 1])) {
    const beg = list[0].textContent?.trim() ?? "";
    const end = list[list.length - 1].textContent?.trim() ?? "";
    return `<m:d><m:dPr><m:begChr m:val="${esc(beg)}"/><m:endChr m:val="${esc(end)}"/></m:dPr><m:e>${seq(list.slice(1, -1))}</m:e></m:d>`;
  }
  let out = "";
  for (let i = 0; i < list.length; i++) {
    const el = list[i];
    const t = tag(el);
    // Sumatoris, productes, integrals: m:nary amb els límits i el que ve després.
    const base = t === "munderover" || t === "msubsup" || t === "munder" || t === "mover" || t === "msub" || t === "msup" ? el.children[0] : el;
    const chr = naryChar(base);
    if (chr) {
      const c = kids(el);
      const lower = t === "munderover" || t === "msubsup" || t === "munder" || t === "msub" ? c[1] : undefined;
      const upper = t === "munderover" || t === "msubsup" ? c[2] : t === "mover" || t === "msup" ? c[1] : undefined;
      const limLoc = t === "munderover" || t === "munder" || t === "mover" ? "undOvr" : "subSup";
      const next = list[i + 1];
      if (next) i++;
      out +=
        `<m:nary><m:naryPr><m:chr m:val="${esc(chr)}"/><m:limLoc m:val="${limLoc}"/>${lower ? "" : '<m:subHide m:val="1"/>'}${upper ? "" : '<m:supHide m:val="1"/>'}</m:naryPr>` +
        `<m:sub>${lower ? node(lower) : ""}</m:sub><m:sup>${upper ? node(upper) : ""}</m:sup><m:e>${next ? node(next) : ""}</m:e></m:nary>`;
      continue;
    }
    out += node(el);
  }
  return out;
}

function node(el: Element): string {
  const c = kids(el);
  switch (tag(el)) {
    case "math":
    case "semantics":
      return tag(el) === "semantics" ? (c[0] ? node(c[0]) : "") : seq(c);
    case "annotation":
    case "annotation-xml":
      return "";
    case "mrow":
    case "mstyle":
    case "mpadded":
    case "mphantom":
    case "menclose":
      return seq(c);
    case "mi": {
      const txt = el.textContent ?? "";
      // Les variables d'una lletra van en cursiva; els noms (sin, log) i les marcades com a normals, rectes.
      return run(txt, txt.length > 1 || el.getAttribute("mathvariant") === "normal");
    }
    case "mn":
    case "mo":
      return run(el.textContent ?? "", true);
    case "mtext":
    case "ms":
      return run(el.textContent ?? "", true);
    case "mspace":
      return run(" ", true);
    case "mfrac": {
      const noBar = /^0(\.0+)?(px|em|ex|pt)?$/.test(el.getAttribute("linethickness") ?? "");
      return `<m:f>${noBar ? '<m:fPr><m:type m:val="noBar"/></m:fPr>' : ""}<m:num>${node(c[0])}</m:num><m:den>${node(c[1])}</m:den></m:f>`;
    }
    case "msqrt":
      return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${seq(c)}</m:e></m:rad>`;
    case "mroot":
      return `<m:rad><m:deg>${node(c[1])}</m:deg><m:e>${node(c[0])}</m:e></m:rad>`;
    case "msup":
      return `<m:sSup><m:e>${node(c[0])}</m:e><m:sup>${node(c[1])}</m:sup></m:sSup>`;
    case "msub":
      return `<m:sSub><m:e>${node(c[0])}</m:e><m:sub>${node(c[1])}</m:sub></m:sSub>`;
    case "msubsup":
      return `<m:sSubSup><m:e>${node(c[0])}</m:e><m:sub>${node(c[1])}</m:sub><m:sup>${node(c[2])}</m:sup></m:sSubSup>`;
    case "munder":
      return `<m:limLow><m:e>${node(c[0])}</m:e><m:lim>${node(c[1])}</m:lim></m:limLow>`;
    case "mover": {
      // \hat x, \bar x, \vec x…: un accent damunt.
      const acc = c[1] && tag(c[1]) === "mo" && (el.getAttribute("accent") === "true" || (c[1].textContent ?? "").length === 1);
      if (acc) return `<m:acc><m:accPr><m:chr m:val="${esc(c[1].textContent ?? "")}"/></m:accPr><m:e>${node(c[0])}</m:e></m:acc>`;
      return `<m:limUpp><m:e>${node(c[0])}</m:e><m:lim>${node(c[1])}</m:lim></m:limUpp>`;
    }
    case "munderover":
      return `<m:limUpp><m:e><m:limLow><m:e>${node(c[0])}</m:e><m:lim>${node(c[1])}</m:lim></m:limLow></m:e><m:lim>${node(c[2])}</m:lim></m:limUpp>`;
    case "mtable":
      return `<m:m>${c
        .filter((r) => tag(r) === "mtr" || tag(r) === "mlabeledtr")
        .map((r) => `<m:mr>${kids(r).map((cell) => `<m:e>${seq(kids(cell))}</m:e>`).join("")}</m:mr>`)
        .join("")}</m:m>`;
    default:
      return c.length ? seq(c) : run(el.textContent ?? "", true);
  }
}

/** MathML → OMML. `display`: equació destacada (en un paràgraf propi). Torna null si no es pot llegir. */
export function mathmlToOmml(mathml: string, display: boolean): string | null {
  const doc = new DOMParser().parseFromString(mathml, "text/html");
  const math = doc.querySelector("math");
  if (!math) return null;
  const body = node(math);
  const xml = `<m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">${body}</m:oMath>`;
  return display ? `<m:oMathPara xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">${xml.replace(' xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"', "")}</m:oMathPara>` : xml;
}
