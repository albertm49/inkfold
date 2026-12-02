// IA de Quire Notes. Funciona amb Claude (Anthropic), ChatGPT (OpenAI) o Gemini (Google), amb la clau de l'usuari.
// Tres feines, iguals per als tres serveis:
// - revisar un text (ortografia, gramàtica, puntuació i estil) i tornar canvis concrets per acceptar-los un a un;
// - ajudar a redactar (millorar, reescriure, escurçar, allargar, resumir, continuar o el que demanis), en streaming;
// - proposar el disseny de pàgina del document.
// Les claus es desen fora de la biblioteca (vegeu `ai_key_set` a lib.rs), una per servei. Com que és una app
// d'escriptori local i la clau és de qui la fa servir, les crides es fan des de la interfície.
// Claude va amb l'SDK oficial; ChatGPT i Gemini, amb les seves API REST (sortida JSON amb esquema i streaming SSE).
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { langForAi, locale, t } from "../i18n";
import { api } from "./api";
import { FONTS, TEMPLATES, type PageCfg } from "./page";
import { readableBg } from "./slides";

export type Provider = "claude" | "openai" | "gemini";
export const PROVIDERS: Record<Provider, { name: string; company: string; keyHint: string; keyUrl: string; keyUrlLabel: string }> = {
  claude: { name: "Claude", company: "Anthropic", keyHint: "sk-ant-…", keyUrl: "https://console.anthropic.com/settings/keys", keyUrlLabel: "console.anthropic.com" },
  openai: { name: "ChatGPT", company: "OpenAI", keyHint: "sk-…", keyUrl: "https://platform.openai.com/api-keys", keyUrlLabel: "platform.openai.com" },
  gemini: { name: "Gemini", company: "Google", keyHint: t("La clau de Google AI Studio"), keyUrl: "https://aistudio.google.com/apikey", keyUrlLabel: "aistudio.google.com" },
};

/**
 * Si una clau és clarament d'un altre servei, de quin (per avisar abans d'enviar-la enlloc).
 * No es comprova el format de la clau del servei triat: els formats canvien (Google en fa servir més d'un);
 * per saber si és bona, es prova contra el servei (`verifyKey`).
 */
export function keyLooksLike(k: string): Provider | null {
  if (/^sk-ant-/.test(k)) return "claude";
  if (/^AIza/.test(k)) return "gemini";
  if (/^sk-(proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}$/.test(k)) return "openai";
  return null;
}

/** Comprova la clau desada amb una petició petita al servei. Torna l'error en català o null si és bona. */
export async function verifyKey(p: Provider): Promise<AiError | null> {
  try {
    if (p === "claude") await (await getClient()).models.list({ limit: 1 });
    else await listModels(p);
    return null;
  } catch (e) {
    return explain(e);
  }
}

export const AI_MODEL = "claude-opus-5-5";
/** Si Claude declina una petició, l'API la torna a provar amb un altre model dins de la mateixa crida. */
const FALLBACK = { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };

/* ---------- Servei i model triats (no són secrets: van al localStorage) ---------- */

const LS_PROVIDER = "inkfold.ai.provider";
const lsModel = (p: Provider) => `inkfold.ai.model.${p}`;

export function currentProvider(): Provider {
  try {
    const v = localStorage.getItem(LS_PROVIDER);
    return v === "openai" || v === "gemini" ? v : "claude";
  } catch {
    return "claude";
  }
}
export function setProvider(p: Provider) {
  try {
    localStorage.setItem(LS_PROVIDER, p);
  } catch {
    /* ignorat */
  }
}
export function currentModel(p: Provider = currentProvider()): string {
  if (p === "claude") return AI_MODEL;
  try {
    return localStorage.getItem(lsModel(p)) || "";
  } catch {
    return "";
  }
}
export function setModel(p: Provider, m: string) {
  try {
    localStorage.setItem(lsModel(p), m);
  } catch {
    /* ignorat */
  }
}

/** Nom per mostrar del model triat («Opus 5.5», «gpt-…», «gemini-…»). */
export function modelLabel(p: Provider = currentProvider()) {
  return p === "claude" ? "Opus 5.5" : currentModel(p) || t("el model per defecte");
}

let client: Anthropic | null = null;
let clientKey = "";

export async function keyOf(p: Provider) {
  const key = (await api.aiKeyGet(p)) ?? "";
  if (!key) throw new AiError("nokey", t("Primer cal connectar la IA amb una clau de l'API de {name}.", { name: PROVIDERS[p].name }));
  return key;
}

async function getClient(): Promise<Anthropic> {
  const key = await keyOf("claude");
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
  if (e instanceof Anthropic.AuthenticationError) return new AiError("auth", t("La clau de l'API no és vàlida. Revisa-la a la pestanya IA."));
  if (e instanceof Anthropic.PermissionDeniedError) return new AiError("auth", t("Aquesta clau no té permís per fer servir el model."));
  if (e instanceof Anthropic.RateLimitError) return new AiError("rate", t("Massa peticions seguides. Torna-ho a provar d'aquí a una estona."));
  if (e instanceof Anthropic.APIConnectionError) return new AiError("net", t("No hi ha connexió amb el servei de {name}. Comprova la connexió a internet.", { name: "Claude" }));
  if (e instanceof Anthropic.APIError && (e.status === 529 || e.status === 503 || e.status === 500))
    return new AiError("rate", t("{name} està saturat ara mateix (té molta demanda). Ho he tornat a provar uns quants cops{alt} i no ha anat bé. Torna-ho a provar d'aquí a una estona.", { name: "Claude", alt: "" }));
  if (e instanceof Anthropic.APIError) return new AiError("other", t("El servei de {name} ha tornat un error ({status}).", { name: "Claude", status: e.status ?? "?" }));
  if (e instanceof DOMException && e.name === "AbortError") return new AiError("other", t("Aturat."));
  if (e instanceof TypeError) return new AiError("net", t("No hi ha connexió amb el servei de {name}. Comprova la connexió a internet.", { name: PROVIDERS[currentProvider()].name }));
  return new AiError("other", e instanceof Error ? e.message : t("Error desconegut"));
}

const refused = () => new AiError("refusal", t("{name} no ha volgut fer aquesta petició.", { name: PROVIDERS[currentProvider()].name }));

/* ---------- ChatGPT i Gemini (REST) ---------- */

/** Error HTTP d'OpenAI o de Google en català. */
export async function httpError(p: Provider, res: Response): Promise<AiError> {
  let detail = "";
  try {
    const j = (await res.json()) as { error?: { message?: string } };
    detail = j.error?.message ?? "";
  } catch {
    /* sense cos */
  }
  const name = PROVIDERS[p].name;
  if (res.status === 401 || (res.status === 400 && /api key/i.test(detail))) return new AiError("auth", t("La clau de l'API no és vàlida. Revisa-la a la pestanya IA."));
  if (res.status === 403) return new AiError("auth", t("Aquesta clau no té permís per fer servir el model."));
  if (res.status === 404) return new AiError("other", t("{name} no troba el model «{model}». Tria'n un altre a la pestanya IA.", { name, model: currentModel(p) }));
  if (res.status === 429) {
    if (p === "openai" && /quota|billing|credit/i.test(detail))
      return new AiError(
        "rate",
        t("El compte d'OpenAI no té saldo per a l'API. Compte: l'API és de pagament a part de la subscripció de ChatGPT (Plus no la inclou). Pots afegir crèdit a platform.openai.com, a «Billing»."),
      );
    if (p === "gemini" && /quota|free.?tier|limit/i.test(detail)) {
      const m = currentModel(p);
      return new AiError(
        "rate",
        /pro|preview|exp/i.test(m) || !/flash/.test(m)
          ? t("El model «{m}» no té quota disponible al teu compte de Google (els models més nous o «pro» sovint no en tenen de gratuïta). Tria un model «flash» al selector Model, a sota.", { m })
          : t("S'ha acabat la quota d'avui del compte de Google per a «{m}». Espera una estona, prova un altre model o activa la facturació a aistudio.google.com.", { m }),
      );
    }
    return new AiError("rate", /quota|billing|credit/i.test(detail) ? t("S'ha acabat el saldo o la quota del compte de {name}.", { name }) : t("Massa peticions seguides. Torna-ho a provar d'aquí a una estona."));
  }
  if (res.status === 503 || res.status === 500 || res.status === 502 || res.status === 504)
    return new AiError("rate", t("{name} està saturat ara mateix (té molta demanda). Ho he tornat a provar uns quants cops{alt} i no ha anat bé. Torna-ho a provar d'aquí a una estona.", { name, alt: p === "gemini" ? t(" i amb altres models") : "" }));
  return new AiError("other", t("El servei de {name} ha tornat un error ({status}).", { name, status: res.status }).replace(/\.$/, detail ? `: ${detail.slice(0, 160)}.` : "."));
}

/* ---------- Errors passatgers: es torna a provar ---------- */

/** Errors que solen passar sols: servei saturat (503), error intern (500, 502, 504) o massa peticions seguides (429 sense quota esgotada). */
const TRANSIENT = new Set([429, 500, 502, 503, 504]);
const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((res, rej) => {
    if (signal?.aborted) return rej(new DOMException("Aborted", "AbortError"));
    const tm = setTimeout(res, ms);
    signal?.addEventListener("abort", () => (clearTimeout(tm), rej(new DOMException("Aborted", "AbortError"))), { once: true });
  });

/* Quota diària gratuïta de Gemini: és per model. Quan un model l'esgota, es recorda fins que Google la torna a posar
 * (a mitjanit de l'hora del Pacífic) i mentrestant es fa servir un altre model, sense gastar una petició per descobrir-ho. */
const QUOTA_KEY = "inkfold.ai.quotaOut";
const quotaDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
function quotaOut(): Record<string, string> {
  try {
    const o = JSON.parse(localStorage.getItem(QUOTA_KEY) || "{}") as Record<string, string>;
    const today = quotaDay();
    return Object.fromEntries(Object.entries(o).filter(([, d]) => d === today));
  } catch {
    return {};
  }
}
const isOut = (m: string) => !!quotaOut()[m];
function markOut(m: string) {
  try {
    localStorage.setItem(QUOTA_KEY, JSON.stringify({ ...quotaOut(), [m]: quotaDay() }));
  } catch {
    /* sense memòria: només es perd el record */
  }
}
const QUOTA_RE = /quota|billing|credit|free.?tier|exhausted/i;

/** Fa la petició i, si el servei està saturat, la repeteix amb una pausa curta. Amb Gemini, si el model triat
 *  continua saturat o se li ha acabat la quota d'avui, prova altres models «flash» del compte (cadascun té la seva
 *  quota) i avisa de quin ha fet servir. */
async function withRetry(p: Provider, model: string, go: (m: string) => Promise<Response>, signal?: AbortSignal): Promise<Response> {
  const models = [model];
  let altsAdded = false;
  const addAlts = async () => {
    if (altsAdded || p !== "gemini") return;
    altsAdded = true;
    // Primer els d'una altra família (versió): quan un està saturat, els de la mateixa família sovint també ho estan.
    const ver = (id: string) => /gemini-(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? "";
    const alts = (await listModels(p).catch(() => [] as string[])).filter((x) => x !== model && /flash/.test(x) && !isOut(x));
    const other = alts.filter((x) => ver(x) !== ver(model));
    const pick = [other[0], alts.find((x) => ver(x) === ver(model)), other.find((x) => ver(x) !== ver(other[0] ?? "")), ...alts];
    models.push(...[...new Set(pick)].filter((x): x is string => !!x).slice(0, 3));
  };
  // El model triat ja no té quota avui: es comença directament per un altre (si n'hi ha).
  if (p === "gemini" && isOut(model)) {
    await addAlts();
    if (models.length > 1) models.shift();
  }
  let last: Response | null = null;
  let why: "busy" | "quota" = "busy";
  for (let mi = 0; mi < models.length && mi < 4; mi++) {
    const m = models[mi];
    // Dos intents per model (amb una pausa curta) i després un altre model: esperar més sol ser en va.
    for (let k = 0; k < 2; k++) {
      const res = await go(m);
      if (res.ok || !TRANSIENT.has(res.status)) {
        if (res.ok && m !== model) {
          const { useStore } = await import("../store");
          useStore
            .getState()
            .showToast(why === "quota" || isOut(model) ? t("La quota d'avui de «{a}» s'ha acabat: s'ha fet servir «{b}».", { a: model, b: m }) : t("«{a}» estava saturat: s'ha fet servir «{b}».", { a: model, b: m }));
        }
        return res;
      }
      last = res;
      if (res.status === 429) {
        const body = await res.clone().text();
        if (QUOTA_RE.test(body)) {
          // Quota esgotada: tornar-ho a provar amb el mateix model no serviria. La diària es recorda fins demà.
          if (/PerDay|per day|daily/i.test(body)) markOut(m);
          why = "quota";
          break;
        }
      }
      if (k < 1) await wait(1500, signal);
    }
    await addAlts();
  }
  return last!;
}

/* ---------- Respostes ràpides ---------- */

/* Els models que «pensen» abans de respondre (Gemini recents, GPT-5, o3…) poden trigar molt: per a aquestes tasques
 * (revisar, redactar, triar un disseny, escriure diapositives) no cal, i es demana que pensin el mínim. Cada família
 * ho demana diferent: Gemini 3 amb `thinkingLevel`, Gemini 2.5 amb `thinkingBudget`, OpenAI amb `reasoning_effort`.
 * Es proven en ordre; la primera que el model accepta es recorda (també entre sessions) per no repetir peticions. */
const FAST_KEY = "inkfold.ai.fastOpt";
function fastCandidates(p: Provider, m: string): Record<string, unknown>[] {
  if (p === "gemini") {
    const v = parseFloat(/gemini-(\d+(?:\.\d+)?)/.exec(m)?.[1] ?? "0");
    const pro = /pro/.test(m) && !/flash/.test(m);
    if (v >= 3) {
      const levels: Record<string, unknown>[] = (pro ? ["low"] : ["minimal", "low"]).map((l) => ({ thinkingConfig: { thinkingLevel: l } }));
      return pro ? levels : [...levels, { thinkingConfig: { thinkingBudget: 0 } }];
    }
    if (/flash/.test(m)) return [{ thinkingConfig: { thinkingBudget: 0 } }];
    if (pro) return [{ thinkingConfig: { thinkingBudget: 128 } }];
    return [];
  }
  if (p === "openai") {
    if (/^gpt-5/.test(m)) return [{ reasoning_effort: "minimal" }, { reasoning_effort: "low" }];
    if (/^o\d/.test(m)) return [{ reasoning_effort: "low" }];
  }
  return [];
}
function fastMemo(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(FAST_KEY) || "{}") as Record<string, number>;
  } catch {
    return {};
  }
}
function setFastMemo(k: string, i: number) {
  try {
    localStorage.setItem(FAST_KEY, JSON.stringify({ ...fastMemo(), [k]: i }));
  } catch {
    /* només es perd el record */
  }
}
/** Envia amb l'opció ràpida que el model accepti; si rebutja una (400), prova la següent i, al final, sense cap. */
async function sendFast(p: Provider, m: string, send: (fast: Record<string, unknown> | null) => Promise<Response>): Promise<Response> {
  const k = `${p}:${m}`;
  const c = fastCandidates(p, m);
  for (let i = fastMemo()[k] ?? 0; i < c.length; i++) {
    const r = await send(c[i]);
    if (r.status !== 400) {
      if (i !== (fastMemo()[k] ?? 0)) setFastMemo(k, i);
      return r;
    }
    setFastMemo(k, i + 1);
  }
  return send(null);
}

/** Converteix un esquema JSON en «estricte» (com demana OpenAI): tots els camps obligatoris i cap camp de més. */
function strict(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(strict);
  if (!schema || typeof schema !== "object") return schema;
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema as Record<string, unknown>)) if (k !== "$schema") o[k] = strict(v);
  if (o.type === "object" && o.properties && typeof o.properties === "object") {
    o.required = Object.keys(o.properties as object);
    o.additionalProperties = false;
  }
  return o;
}

/** Llista de models que la clau pot fer servir, amb el recomanat primer. */
export async function listModels(p: Provider): Promise<string[]> {
  if (p === "claude") return [AI_MODEL];
  const key = await keyOf(p);
  if (p === "openai") {
    const res = await fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${key}` } });
    if (!res.ok) throw await httpError(p, res);
    const j = (await res.json()) as { data: { id: string; created?: number }[] };
    // Només models de xat de text (fora àudio, imatge, cerca, transcripció…).
    const ok = j.data.filter((m) => /^(gpt-|o\d|chatgpt-)/.test(m.id) && !/(audio|realtime|image|tts|transcribe|search|embedding|instruct|moderation|codex|computer)/.test(m.id) && !/-\d{4}-\d{2}-\d{2}$/.test(m.id));
    const rank = (id: string) => (/(mini|nano)/.test(id) ? 1 : 0);
    return ok.sort((a, b) => rank(a.id) - rank(b.id) || (b.created ?? 0) - (a.created ?? 0) || b.id.localeCompare(a.id)).map((m) => m.id);
  }
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key } });
  if (!res.ok) throw await httpError(p, res);
  const j = (await res.json()) as { models: { name: string; supportedGenerationMethods?: string[] }[] };
  const ok = j.models
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent") && /^models\/gemini-/.test(m.name) && !/(embedding|image|tts|audio|live|vision|aqa|learnlm|-\d{3}$)/.test(m.name))
    .map((m) => m.name.replace(/^models\//, ""));
  const ver = (id: string) => parseFloat(/gemini-(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? "0");
  // Primer els models estables amb nom normal («gemini-X-flash», «gemini-X-pro»): els de prova o amb nom en clau
  // sovint no tenen quota gratuïta. I «flash» abans que «pro», perquè la quota gratuïta de «flash» és molt més gran.
  const stable = (id: string) => /^gemini-\d+(\.\d+)?-(pro|flash|flash-lite)(-\d{3})?$/.test(id);
  const rank = (id: string) => (/flash-lite|lite/.test(id) ? 1 : /flash/.test(id) ? 0 : /pro/.test(id) ? 0.5 : 2);
  return ok.sort((a, b) => Number(stable(b)) - Number(stable(a)) || ver(b) - ver(a) || rank(a) - rank(b) || a.localeCompare(b));
}

/** El model triat o, si encara no n'hi ha cap, el primer de la llista (i es recorda). */
async function modelFor(p: Provider) {
  let m = currentModel(p);
  if (!m) {
    m = (await listModels(p))[0] ?? (p === "openai" ? "gpt-4o" : "gemini-1.5-pro");
    setModel(p, m);
  }
  return m;
}

/** Resposta JSON validada amb zod, per a ChatGPT o Gemini. */
async function restStructured<T>(p: Provider, system: string, user: string, schema: z.ZodType<T>, name: string): Promise<T> {
  const key = await keyOf(p);
  const model = await modelFor(p);
  const js = z.toJSONSchema(schema);
  let text = "";
  if (p === "openai") {
    const res = await withRetry(p, model, (m) => sendFast(p, m, (fast) => fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: m,
        ...(fast ?? {}),
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        response_format: { type: "json_schema", json_schema: { name, strict: true, schema: strict(js) } },
      }),
    })));
    if (!res.ok) throw await httpError(p, res);
    const j = (await res.json()) as { choices: { message: { content: string | null; refusal?: string | null }; finish_reason?: string }[] };
    const c = j.choices[0];
    if (c?.message.refusal || c?.finish_reason === "content_filter") throw refused();
    text = c?.message.content ?? "";
  } else {
    const body = (withSchema: boolean, fast: Record<string, unknown> | null) =>
      JSON.stringify({
        systemInstruction: { parts: [{ text: system + (withSchema ? "" : `
Reply only with JSON matching this schema: ${JSON.stringify(js)}`) }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { responseMimeType: "application/json", ...(withSchema ? { responseJsonSchema: js } : {}), ...(fast ?? {}) },
      });
    const url = (m: string) => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`;
    const headers = { "x-goog-api-key": key, "Content-Type": "application/json" };
    const res = await withRetry(p, model, async (m) => {
      const r = await sendFast(p, m, (fast) => fetch(url(m), { method: "POST", headers, body: body(true, fast) }));
      // Models que no accepten l'esquema JSON complet (400, o a vegades un error intern, 500): es demana el JSON
      // a les instruccions.
      return r.status === 400 || r.status === 500 ? sendFast(p, m, (fast) => fetch(url(m), { method: "POST", headers, body: body(false, fast) })) : r;
    });
    if (!res.ok) throw await httpError(p, res);
    const j = (await res.json()) as { promptFeedback?: { blockReason?: string }; candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[] };
    const c = j.candidates?.[0];
    if (j.promptFeedback?.blockReason || c?.finishReason === "SAFETY" || c?.finishReason === "PROHIBITED_CONTENT") throw refused();
    // Els models que «pensen» poden tornar parts de raonament (`thought`): no són la resposta.
    text = (c?.content?.parts ?? []).filter((x) => !(x as { thought?: boolean }).thought).map((x) => x.text ?? "").join("");
  }
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new AiError("other", t("La resposta de la IA no s'ha pogut llegir. Torna-ho a provar."));
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new AiError("other", t("La resposta de la IA no té el format esperat. Torna-ho a provar."));
  return parsed.data;
}

/** Text en streaming (SSE) per a ChatGPT o Gemini. */
async function restStream(p: Provider, system: string, user: string, signal: AbortSignal | undefined, onText: (d: string) => void): Promise<void> {
  const key = await keyOf(p);
  const model = await modelFor(p);
  const res = await withRetry(
    p,
    model,
    (m) =>
      sendFast(p, m, (fast) =>
        p === "openai"
          ? fetch("https://api.openai.com/v1/chat/completions", {
              method: "POST",
              signal,
              headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
              body: JSON.stringify({ model: m, ...(fast ?? {}), stream: true, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
            })
          : fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:streamGenerateContent?alt=sse`, {
              method: "POST",
              signal,
              headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
              body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }], ...(fast ? { generationConfig: fast } : {}) }),
            }),
      ),
    signal,
  );
  if (!res.ok || !res.body) throw await httpError(p, res);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      let j: Record<string, unknown>;
      try {
        j = JSON.parse(data);
      } catch {
        continue;
      }
      if (p === "openai") {
        const ch = (j.choices as { delta?: { content?: string; refusal?: string }; finish_reason?: string }[] | undefined)?.[0];
        if (ch?.delta?.refusal || ch?.finish_reason === "content_filter") throw refused();
        if (ch?.delta?.content) onText(ch.delta.content);
      } else {
        const c = (j.candidates as { finishReason?: string; content?: { parts?: { text?: string }[] } }[] | undefined)?.[0];
        if ((j.promptFeedback as { blockReason?: string } | undefined)?.blockReason || c?.finishReason === "SAFETY") throw refused();
        for (const part of c?.content?.parts ?? []) if (part.text && !(part as { thought?: boolean }).thought) onText(part.text);
      }
    }
  }
}

/* ---------- Revisar ---------- */

export type AiLang = "auto" | "ca" | "es" | "en";
export const AI_LANGS: Record<AiLang, string> = { auto: t("Detecta l'idioma"), ca: t("Català"), es: t("Castellà"), en: t("Anglès") };
const LANG_NAME: Record<Exclude<AiLang, "auto">, string> = { ca: "Catalan (central Catalan, IEC norms)", es: "Spanish", en: "English" };

/** Exemples per al camp `language` (el nom de l'idioma surt a la interfície, en l'idioma de la interfície). */
const LANG_EXAMPLES = { ca: "«català», «castellà», «anglès»", es: "«catalán», «castellano», «inglés»", en: "“Catalan”, “Spanish”, “English”" };

const EditSchema = z.object({
  language: z.string().describe(`Language of the text, named in ${langForAi()} (e.g. ${LANG_EXAMPLES[locale()]})`),
  edits: z.array(
    z.object({
      original: z.string().describe("Exact substring of the text to change, copied character by character, long enough to be unique"),
      replacement: z.string().describe("The corrected version of that substring"),
      kind: z.enum(["ortografia", "gramàtica", "puntuació", "estil"]),
      reason: z.string().describe(`Very short explanation in ${langForAi()}, second person, for the writer`),
    }),
  ),
});
export type AiEdit = z.infer<typeof EditSchema>["edits"][number];

/** Parteix un text llarg en trossos d'uns `size` caràcters, sempre entre paràgrafs (o, si un paràgraf és molt
 *  llarg, entre frases). Cada tros es revisa a part i alhora: un document llarg va molt més de pressa. */
export function splitForReview(text: string, size = 2400): string[] {
  if (text.length <= size * 1.3) return [text];
  const paras = text.split(/(?<=\n\s*\n)/);
  const pieces: string[] = [];
  for (const p of paras) {
    if (p.length <= size) pieces.push(p);
    else pieces.push(...p.split(/(?<=[.!?…]\s+)(?=\S)/));
  }
  const out: string[] = [];
  let cur = "";
  for (const p of pieces) {
    if (cur && cur.length + p.length > size) {
      out.push(cur);
      cur = "";
    }
    cur += p;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

/** Fa `fn` per a cada element, amb com a molt `n` alhora. */
async function pool<T, R>(items: T[], n: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

/** Revisa un text i torna els canvis que proposa, cadascun amb el tros exacte que substitueix.
 *  Un text llarg es revisa a trossos en paral·lel; `onPart` rep els canvis de cada tros així que arriben. */
export async function reviewText(text: string, lang: AiLang, includeStyle: boolean, onPart?: (r: { language: string; edits: AiEdit[] }) => void): Promise<{ language: string; edits: AiEdit[] }> {
  const parts = splitForReview(text);
  if (parts.length === 1) {
    const r = await reviewChunk(text, lang, includeStyle);
    onPart?.(r);
    return r;
  }
  let first: AiError | null = null;
  const res = await pool(parts, 4, async (part) => {
    try {
      const r = await reviewChunk(part, lang, includeStyle);
      onPart?.(r);
      return r;
    } catch (e) {
      first ??= e instanceof AiError ? e : explain(e);
      return null;
    }
  });
  const ok = res.filter((r): r is { language: string; edits: AiEdit[] } => !!r);
  if (!ok.length && first) throw first;
  return { language: ok[0]?.language ?? "", edits: ok.flatMap((r) => r.edits) };
}

async function reviewChunk(text: string, lang: AiLang, includeStyle: boolean): Promise<{ language: string; edits: AiEdit[] }> {
  const p = currentProvider();
  const target = lang === "auto" ? "Detect the language of the text and correct it in that language." : `The text is in ${LANG_NAME[lang]}. Correct it according to the norms of that language.`;
  const system =
    "You are a meticulous copy editor inside a writing app. You find real errors and propose minimal, precise fixes. " +
    "Each edit must quote an exact substring of the user's text in `original` (same characters, accents, apostrophes and spacing) so the app can find and replace it. " +
    "Keep each edit as small as possible but unique within the text. Never rewrite whole paragraphs. Keep the author's voice and Markdown formatting. " +
    `Explanations go in ${langForAi()}, in the second person, in a few words. If there is nothing to fix, return an empty list.`;
  const user = `${target}\n${includeStyle ? "Also suggest a few clear style improvements (wordiness, repetition, unnatural phrasing), marked as «estil»." : "Only fix spelling, grammar and punctuation; no style changes."}\n\n<text>\n${text}\n</text>`;
  try {
    let out: z.infer<typeof EditSchema> | null;
    if (p === "claude") {
      const c = await getClient();
      const r = await c.beta.messages.parse({
        model: AI_MODEL,
        max_tokens: 16000,
        ...FALLBACK,
        system,
        messages: [{ role: "user", content: user }],
        output_config: { format: betaZodOutputFormat(EditSchema) },
      });
      if (r.stop_reason === "refusal") throw refused();
      out = r.parsed_output;
    } else out = await restStructured(p, system, user, EditSchema, "edits");
    if (!out) throw new AiError("other", t("La resposta de la IA no s'ha pogut llegir. Torna-ho a provar."));
    // Només els canvis que de debò es poden aplicar: el tros ha de ser al text i ha de canviar alguna cosa.
    return { language: out.language, edits: out.edits.filter((e) => e.original && e.original !== e.replacement && text.includes(e.original)) };
  } catch (e) {
    throw explain(e);
  }
}

/* ---------- Redactar ---------- */

export type WriteAction = "improve" | "formal" | "plain" | "shorter" | "longer" | "summary" | "continue" | "translate" | "custom";
export const WRITE_ACTIONS: [WriteAction, string][] = [
  ["improve", t("Millora-ho")],
  ["plain", t("Més planer")],
  ["formal", t("Més formal")],
  ["shorter", t("Més curt")],
  ["longer", t("Més llarg")],
  ["summary", t("Resumeix")],
  ["continue", t("Continua")],
  ["translate", t("Tradueix")],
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
  const p = currentProvider();
  const task =
    o.action === "custom"
      ? `Do what the writer asks: ${o.instruction ?? ""}`
      : o.action === "translate"
        ? `Translate this text into ${o.targetLang ?? "English"}, naturally, keeping the formatting.`
        : ACTION_PROMPT[o.action];
  const system =
    "You are a writing assistant inside a document editor. Reply with the resulting text only, in Markdown, ready to paste into the document: no preamble, no quotes around it, no explanations. " +
    "Unless asked to translate, write in the same language as the text. Keep any Markdown formatting (headings, lists, bold, links) that makes sense.";
  const user = `<document_context>\n${o.context.slice(0, 60000)}\n</document_context>\n\n<text>\n${o.text}\n</text>\n\n${task}`;
  try {
    if (p !== "claude") {
      let acc = "";
      await restStream(p, system, user, o.signal, (d) => {
        acc += d;
        o.onText?.(acc);
      });
      return acc.trim();
    }
    const c = await getClient();
    const stream = c.beta.messages.stream(
      {
        model: AI_MODEL,
        max_tokens: 64000,
        ...FALLBACK,
        system,
        messages: [{ role: "user", content: user }],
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
  explanation: z.string().describe(`Two or three sentences in ${langForAi()}, second person, explaining the choices`),
});

const clamp = (n: number, lo: number, hi: number, d: number) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d);
const hex = (s: string, d: string) => (/^#[0-9a-f]{6}$/i.test(s.trim()) ? s.trim().toLowerCase() : d);

/** Proposa un disseny de pàgina per al document. Torna la configuració nova i l'explicació. */
export async function designDocument(o: { title: string; outline: string; sample: string; current: PageCfg; wish?: string }): Promise<{ cfg: PageCfg; explanation: string }> {
  const p = currentProvider();
  const system =
    "You are a book and document designer. Given a document's title, outline and a sample, choose a page design that suits its purpose and readers: " +
    "fonts (only from the allowed list), sizes, line height, colors (calm, readable, print-friendly; headings may carry one accent color), margins in millimetres (between 12 and 40), header and footer. " +
    `Prefer restraint and good typography over decoration. Explain your choices briefly in ${langForAi()}.`;
  const user =
    `Allowed fonts: ${FONT_NAMES.join(", ")}.\nCurrent design: ${JSON.stringify(o.current)}.\n` +
    (o.wish ? `The writer wants: ${o.wish}\n` : "") +
    `\n<title>${o.title}</title>\n<outline>\n${o.outline.slice(0, 8000)}\n</outline>\n<sample>\n${o.sample.slice(0, 12000)}\n</sample>`;
  try {
    let d: z.infer<typeof DesignSchema> | null;
    if (p === "claude") {
      const c = await getClient();
      const r = await c.beta.messages.parse({
        model: AI_MODEL,
        max_tokens: 16000,
        ...FALLBACK,
        system,
        messages: [{ role: "user", content: user }],
        output_config: { format: betaZodOutputFormat(DesignSchema) },
      });
      if (r.stop_reason === "refusal") throw refused();
      d = r.parsed_output;
    } else d = await restStructured(p, system, user, DesignSchema, "design");
    if (!d) throw new AiError("other", t("La resposta de la IA no s'ha pogut llegir. Torna-ho a provar."));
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

/* ---------- Presentacions ---------- */

/** Crida amb sortida estructurada (esquema zod) a qualsevol dels tres serveis. */
async function structured<T>(system: string, user: string, schema: z.ZodType<T>, name: string, maxTokens = 16000): Promise<T> {
  const p = currentProvider();
  try {
    let d: T | null;
    if (p === "claude") {
      const c = await getClient();
      const r = await c.beta.messages.parse({
        model: AI_MODEL,
        max_tokens: maxTokens,
        ...FALLBACK,
        system,
        messages: [{ role: "user", content: user }],
        output_config: { format: betaZodOutputFormat(schema as never) },
      });
      if (r.stop_reason === "refusal") throw refused();
      d = r.parsed_output as T | null;
    } else d = await restStructured(p, system, user, schema, name);
    if (!d) throw new AiError("other", t("La resposta de la IA no s'ha pogut llegir. Torna-ho a provar."));
    return d;
  } catch (e) {
    throw explain(e);
  }
}

const LAYOUT_IDS = ["title", "section", "content", "two", "image", "blank"] as const;
const LAYOUT_HELP =
  "Layouts: title (cover: big centered title + subtitle), section (section divider: big title + short line), content (title + body text or bullets), " +
  "two (title + two columns: body and body2), image (title + one big image in the body), blank (only free boxes).";

const SlideDesignSchema = z.object({
  theme: z.string().describe("Theme id from the allowed list"),
  slides: z.array(z.object({ index: z.number().describe("0-based slide index"), layout: z.enum(LAYOUT_IDS), background: z.string().describe("Empty for the theme background, or #rrggbb for an accent slide (use sparingly)") })),
  explanation: z.string().describe(`Two or three sentences in ${langForAi()}, second person, explaining the choices`),
});
export type SlideDesign = { theme: string; slides: { index: number; layout: (typeof LAYOUT_IDS)[number]; bg?: string }[]; explanation: string };

/** Proposa un tema per a la presentació i la disposició de cada diapositiva. */
export async function designSlides(o: { title: string; current: string; themes: { id: string; name: string; bg: string; fg: string; accent: string }[]; slides: { layout: string; title: string; body: string; body2: string; images: number }[]; wish?: string }): Promise<SlideDesign> {
  const system =
    "You are a presentation designer. Given a slide deck, choose the theme that best suits its subject and audience, and the best layout for each slide. " +
    LAYOUT_HELP +
    " The first slide is usually the cover; use section for slides that only introduce a new part; use two when a slide compares two things or has text plus an image; use image when a slide is mostly one picture. " +
    "The author pressed a button to get a new design, so the result must look visibly different and better: pick a theme other than the current one " +
    "(unless the author's wish clearly asks to keep it), fix layouts that do not fit the content, and give the cover and section slides an accent background " +
    "(a #rrggbb that harmonises with the theme and keeps its text readable). Other slides keep the theme background. " +
    `Never choose a layout that would hide text the slide has (blank hides title and body; only two shows body2). Explain briefly in ${langForAi()}.`;
  const user =
    `Themes: ${JSON.stringify(o.themes)}\nCurrent theme: ${o.current}\n` +
    (o.wish ? `The author wants: ${o.wish}\n` : "") +
    `\n<title>${o.title}</title>\n<slides>\n${JSON.stringify(o.slides.map((s, i) => ({ index: i, ...s, body: s.body.slice(0, 600), body2: s.body2.slice(0, 300) }))).slice(0, 30000)}\n</slides>`;
  const d = await structured(system, user, SlideDesignSchema, "slide_design");
  return {
    theme: o.themes.some((t) => t.id === d.theme) ? d.theme : o.themes[0].id,
    slides: d.slides.filter((s) => Number.isInteger(s.index) && s.index >= 0 && s.index < o.slides.length).map((s) => ({ index: s.index, layout: s.layout, bg: /^#[0-9a-f]{6}$/i.test(s.background.trim()) ? readableBg(s.background.trim()) : undefined })),
    explanation: d.explanation,
  };
}

const DraftSchema = z.object({
  slides: z.array(
    z.object({
      layout: z.enum(LAYOUT_IDS),
      title: z.string().describe("Short slide title, plain text"),
      body: z.string().describe("Markdown: short bullets (- ) or one or two short sentences; for title/section layouts a subtitle line"),
      body2: z.string().describe("Markdown for the second column (layout two only), else empty"),
      notes: z.string().describe("Speaker notes: what to say, 1-4 sentences"),
    }),
  ),
});
export type DraftSlide = z.infer<typeof DraftSchema>["slides"][number];

/** Escriu diapositives a partir d'un tema o d'un text (un document, uns apunts…). */
export async function draftSlides(o: { topic: string; source?: string; count: number; lang: string }): Promise<DraftSlide[]> {
  const system =
    "You write clear, well-structured slide decks. " +
    LAYOUT_HELP +
    " Do not use the image layout (there are no images yet). Start with a cover slide; use section slides to separate parts in longer decks; keep slides short " +
    "(a title and at most 5 brief bullets, no full paragraphs); put the detail in the speaker notes. Write everything in " +
    o.lang +
    ". If a source text is given, base the slides on it faithfully and do not invent facts.";
  const user = `Write about ${Math.max(3, Math.min(30, o.count))} slides.\n<topic>${o.topic}</topic>` + (o.source ? `\n<source>\n${o.source.slice(0, 60000)}\n</source>` : "");
  const d = await structured(system, user, DraftSchema, "slides", 16000);
  return d.slides.map((s) => ({ ...s, layout: s.layout === "image" ? "content" : s.layout }));
}
