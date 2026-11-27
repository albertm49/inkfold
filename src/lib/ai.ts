// IA d'Inkfold amb Claude (SDK oficial d'Anthropic). Tres feines:
// - revisar un text (ortografia, gramàtica, puntuació i estil) i tornar canvis concrets per acceptar-los un a un;
// - ajudar a redactar (millorar, reescriure, escurçar, allargar, resumir, continuar o el que demanis), en streaming;
// - proposar el disseny de pàgina del document.
// La clau la posa l'usuari i es desa fora de la biblioteca (vegeu `ai_key_set` a lib.rs). Com que és una app
// d'escriptori local i la clau és de qui la fa servir, les crides es fan des de la interfície.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { api } from "./api";
import { FONTS, TEMPLATES, type PageCfg } from "./page";

export const AI_MODEL = "claude-opus-5-5";
/** Si Claude declina una petició, l'API la torna a provar amb un altre model dins de la mateixa crida. */
const FALLBACK = { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };

let client: Anthropic | null = null;
let clientKey = "";

async function getClient(): Promise<Anthropic> {
  const key = (await api.aiKeyGet()) ?? "";
  if (!key) throw new AiError("nokey", "Primer cal connectar la IA amb una clau de l'API de Claude.");
  if (!client || key !== clientKey) {
    client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
    clientKey = key;
  }
  return client;
}

export class AiError extends Error {
  constructor(
    public kind: "nokey" | "auth" | "rate" | "net" | "refusal" | "other",
    msg: string,
  ) {
    super(msg);
  }
}

/** Errors de l'API en català, del més concret al més general. */
function explain(e: unknown): AiError {
  if (e instanceof AiError) return e;
  if (e instanceof Anthropic.AuthenticationError) return new AiError("auth", "La clau de l'API no és vàlida. Revisa-la a la pestanya IA.");
  if (e instanceof Anthropic.PermissionDeniedError) return new AiError("auth", "Aquesta clau no té permís per fer servir el model.");
  if (e instanceof Anthropic.RateLimitError) return new AiError("rate", "Massa peticions seguides. Torna-ho a provar d'aquí a una estona.");
  if (e instanceof Anthropic.APIConnectionError) return new AiError("net", "No hi ha connexió amb el servei de Claude. Comprova la connexió a internet.");
  if (e instanceof Anthropic.APIError) return new AiError("other", `El servei de Claude ha tornat un error (${e.status ?? "?"}).`);
  return new AiError("other", e instanceof Error ? e.message : "Error desconegut");
}

const refused = () => new AiError("refusal", "Claude no ha volgut fer aquesta petició.");

/* ---------- Revisar ---------- */

export type AiLang = "auto" | "ca" | "es" | "en";
export const AI_LANGS: Record<AiLang, string> = { auto: "Detecta l'idioma", ca: "Català", es: "Castellà", en: "Anglès" };
const LANG_NAME: Record<Exclude<AiLang, "auto">, string> = { ca: "Catalan (central Catalan, IEC norms)", es: "Spanish", en: "English" };

const EditSchema = z.object({
  language: z.string().describe("Language of the text, in Catalan (e.g. «català», «castellà», «anglès»)"),
  edits: z.array(
    z.object({
      original: z.string().describe("Exact substring of the text to change, copied character by character, long enough to be unique"),
      replacement: z.string().describe("The corrected version of that substring"),
      kind: z.enum(["ortografia", "gramàtica", "puntuació", "estil"]),
      reason: z.string().describe("Very short explanation in Catalan, second person, for the writer"),
    }),
  ),
});
export type AiEdit = z.infer<typeof EditSchema>["edits"][number];

/** Revisa un text i torna els canvis que proposa, cadascun amb el tros exacte que substitueix. */
export async function reviewText(text: string, lang: AiLang, includeStyle: boolean): Promise<{ language: string; edits: AiEdit[] }> {
  const c = await getClient();
  const target = lang === "auto" ? "Detect the language of the text and correct it in that language." : `The text is in ${LANG_NAME[lang]}. Correct it according to the norms of that language.`;
  try {
    const r = await c.beta.messages.parse({
      model: AI_MODEL,
      max_tokens: 16000,
      ...FALLBACK,
      system:
        "You are a meticulous copy editor inside a writing app. You find real errors and propose minimal, precise fixes. " +
        "Each edit must quote an exact substring of the user's text in `original` (same characters, accents, apostrophes and spacing) so the app can find and replace it. " +
        "Keep each edit as small as possible but unique within the text. Never rewrite whole paragraphs. Keep the author's voice and Markdown formatting. " +
        "Explanations go in Catalan, in the second person, in a few words. If there is nothing to fix, return an empty list.",
      messages: [
        {
          role: "user",
          content: `${target}\n${includeStyle ? "Also suggest a few clear style improvements (wordiness, repetition, unnatural phrasing), marked as «estil»." : "Only fix spelling, grammar and punctuation; no style changes."}\n\n<text>\n${text}\n</text>`,
        },
      ],
      output_config: { format: betaZodOutputFormat(EditSchema) },
    });
    if (r.stop_reason === "refusal") throw refused();
    const out = r.parsed_output;
    if (!out) throw new AiError("other", "La resposta de la IA no s'ha pogut llegir. Torna-ho a provar.");
    // Només els canvis que de debò es poden aplicar: el tros ha de ser al text i ha de canviar alguna cosa.
    return { language: out.language, edits: out.edits.filter((e) => e.original && e.original !== e.replacement && text.includes(e.original)) };
  } catch (e) {
    throw explain(e);
  }
}

/* ---------- Redactar ---------- */

export type WriteAction = "improve" | "formal" | "plain" | "shorter" | "longer" | "summary" | "continue" | "translate" | "custom";
export const WRITE_ACTIONS: [WriteAction, string][] = [
  ["improve", "Millora-ho"],
  ["plain", "Més planer"],
  ["formal", "Més formal"],
  ["shorter", "Més curt"],
  ["longer", "Més llarg"],
  ["summary", "Resumeix"],
  ["continue", "Continua"],
  ["translate", "Tradueix"],
];

const ACTION_PROMPT: Record<Exclude<WriteAction, "custom" | "translate">, string> = {
  improve: "Improve the clarity, flow and correctness of this text while keeping its meaning, length and the author's voice.",
  plain: "Rewrite this text in plainer, more direct language that anyone can follow. Keep the meaning.",
  formal: "Rewrite this text in a more formal, professional register. Keep the meaning.",
  shorter: "Make this text noticeably shorter (about half), keeping every important idea.",
  longer: "Expand this text with more detail and explanation, in the same voice, without inventing facts.",
  summary: "Summarize this text in a short paragraph (or a few bullet points if it lists several items).",
  continue: "Continue writing from where this text ends, in the same language, voice and style, for one or two paragraphs. Return only the new text.",
};

/**
 * Redacta segons l'acció i torna el text final en Markdown. `onText` rep el text a mesura que arriba.
 * `context` és el document al voltant, perquè la IA sàpiga de què va (no es reescriu).
 */
export async function writeText(o: { action: WriteAction; text: string; context: string; instruction?: string; targetLang?: string; signal?: AbortSignal; onText?: (sofar: string) => void }): Promise<string> {
  const c = await getClient();
  const task =
    o.action === "custom"
      ? `Do what the writer asks: ${o.instruction ?? ""}`
      : o.action === "translate"
        ? `Translate this text into ${o.targetLang ?? "English"}, naturally, keeping the formatting.`
        : ACTION_PROMPT[o.action];
  try {
    const stream = c.beta.messages.stream(
      {
        model: AI_MODEL,
        max_tokens: 64000,
        ...FALLBACK,
        system:
          "You are a writing assistant inside a document editor. Reply with the resulting text only, in Markdown, ready to paste into the document: no preamble, no quotes around it, no explanations. " +
          "Unless asked to translate, write in the same language as the text. Keep any Markdown formatting (headings, lists, bold, links) that makes sense.",
        messages: [
          {
            role: "user",
            content: `<document_context>\n${o.context.slice(0, 60000)}\n</document_context>\n\n<text>\n${o.text}\n</text>\n\n${task}`,
          },
        ],
      },
      { signal: o.signal },
    );
    let sofar = "";
    stream.on("text", (d) => {
      sofar += d;
      o.onText?.(sofar);
    });
    const msg = await stream.finalMessage();
    if (msg.stop_reason === "refusal") throw refused();
    return msg.content
      .filter((b) => b.type === "text")
      .map((b) => (b as { text: string }).text)
      .join("")
      .trim();
  } catch (e) {
    throw explain(e);
  }
}

/* ---------- Dissenyar ---------- */

const FONT_NAMES = Object.keys(FONTS) as [string, ...string[]];
const DesignSchema = z.object({
  template: z.enum([...(Object.keys(TEMPLATES) as [string, ...string[]]), "Personalitzada"]).describe("Closest base template, or «Personalitzada»"),
  font: z.enum(FONT_NAMES),
  headingFont: z.enum(FONT_NAMES),
  sizePt: z.number().describe("Body text size in points, between 9 and 14"),
  lineHeight: z.number().describe("Line height multiplier, between 1.2 and 2"),
  textColor: z.string().describe("Body text color as #rrggbb, dark and readable"),
  headingColor: z.string().describe("Heading color as #rrggbb"),
  marginsMm: z.object({ top: z.number(), bottom: z.number(), left: z.number(), right: z.number() }),
  header: z.string().describe("Header text; may use {títol}, {pàgina}, {total}; empty for none"),
  footer: z.string().describe("Footer text; may use {pàgina}, {total}, {títol}; empty for none"),
  numberHeadings: z.boolean(),
  noHeaderOnFirstPage: z.boolean(),
  explanation: z.string().describe("Two or three sentences in Catalan, second person, explaining the choices"),
});

const clamp = (n: number, lo: number, hi: number, d: number) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d);
const hex = (s: string, d: string) => (/^#[0-9a-f]{6}$/i.test(s.trim()) ? s.trim().toLowerCase() : d);

/** Proposa un disseny de pàgina per al document. Torna la configuració nova i l'explicació. */
export async function designDocument(o: { title: string; outline: string; sample: string; current: PageCfg; wish?: string }): Promise<{ cfg: PageCfg; explanation: string }> {
  const c = await getClient();
  try {
    const r = await c.beta.messages.parse({
      model: AI_MODEL,
      max_tokens: 16000,
      ...FALLBACK,
      system:
        "You are a book and document designer. Given a document's title, outline and a sample, choose a page design that suits its purpose and readers: " +
        "fonts (only from the allowed list), sizes, line height, colors (calm, readable, print-friendly; headings may carry one accent color), margins in millimetres (between 12 and 40), header and footer. " +
        "Prefer restraint and good typography over decoration. Explain your choices briefly in Catalan.",
      messages: [
        {
          role: "user",
          content:
            `Allowed fonts: ${FONT_NAMES.join(", ")}.\nCurrent design: ${JSON.stringify(o.current)}.\n` +
            (o.wish ? `The writer wants: ${o.wish}\n` : "") +
            `\n<title>${o.title}</title>\n<outline>\n${o.outline.slice(0, 8000)}\n</outline>\n<sample>\n${o.sample.slice(0, 12000)}\n</sample>`,
        },
      ],
      output_config: { format: betaZodOutputFormat(DesignSchema) },
    });
    if (r.stop_reason === "refusal") throw refused();
    const d = r.parsed_output;
    if (!d) throw new AiError("other", "La resposta de la IA no s'ha pogut llegir. Torna-ho a provar.");
    const cur = o.current;
    const cfg: PageCfg = {
      ...cur,
      tpl: "Personalitzada",
      font: FONTS[d.font] ? d.font : cur.font,
      hfont: FONTS[d.headingFont] ? d.headingFont : cur.hfont,
      pt: Math.round(clamp(d.sizePt, 9, 14, cur.pt) * 2) / 2,
      lh: Math.round(clamp(d.lineHeight, 1.2, 2, cur.lh) * 20) / 20,
      color: hex(d.textColor, cur.color),
      hcolor: hex(d.headingColor, cur.hcolor),
      m: { t: clamp(d.marginsMm.top, 12, 40, cur.m.t), b: clamp(d.marginsMm.bottom, 12, 40, cur.m.b), l: clamp(d.marginsMm.left, 12, 40, cur.m.l), r: clamp(d.marginsMm.right, 12, 40, cur.m.r) },
      header: d.header,
      footer: d.footer,
      hnum: d.numberHeadings,
      firstNoHeader: d.noHeaderOnFirstPage,
    };
    return { cfg, explanation: d.explanation };
  } catch (e) {
    throw explain(e);
  }
}
