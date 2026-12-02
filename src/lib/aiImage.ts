// Editar una imatge demanant-ho amb paraules («treu el fons», «en blanc i negre»…).
// Claude no fa imatges: es fa amb Gemini (models «…-image») o amb OpenAI (models «gpt-image»), amb la clau que
// la persona ja hagi posat. Es fa servir el model d'imatge més nou que el compte tingui disponible.
import { AiError, currentProvider, httpError, keyOf, type Provider } from "./ai";
import { api } from "./api";
import { t } from "../i18n";

export type ImageProvider = Extract<Provider, "gemini" | "openai">;

/** Proveïdors d'imatge amb clau, començant pel que està triat a la pestanya IA. */
export async function imageProviders(): Promise<ImageProvider[]> {
  const out: ImageProvider[] = [];
  for (const p of ["gemini", "openai"] as const) if ((await api.aiKeyGet(p).catch(() => null)) ?? "") out.push(p);
  const cur = currentProvider();
  return out.sort((a, b) => Number(b === cur) - Number(a === cur));
}

const memo: Partial<Record<ImageProvider, string>> = {};

async function imageModel(p: ImageProvider, key: string): Promise<string> {
  if (memo[p]) return memo[p]!;
  let pick = p === "gemini" ? "gemini-2.5-flash-image" : "gpt-image-1";
  try {
    if (p === "gemini") {
      const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key } });
      if (res.ok) {
        const j = (await res.json()) as { models: { name: string; supportedGenerationMethods?: string[] }[] };
        const ver = (id: string) => parseFloat(/gemini-(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? "0");
        const list = j.models
          .filter((m) => m.supportedGenerationMethods?.includes("generateContent") && /^models\/gemini-.*image/.test(m.name) && !/(generation|imagen)/.test(m.name))
          .map((m) => m.name.replace(/^models\//, ""))
          // Els estables abans que els de prova, i els més nous primer.
          .sort((a, b) => Number(/preview|exp/.test(a)) - Number(/preview|exp/.test(b)) || ver(b) - ver(a));
        if (list[0]) pick = list[0];
      }
    } else {
      const res = await fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${key}` } });
      if (res.ok) {
        const j = (await res.json()) as { data: { id: string; created?: number }[] };
        const list = j.data.filter((m) => /^gpt-image/.test(m.id) && !/-\d{4}-\d{2}-\d{2}$/.test(m.id)).sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
        if (list[0]) pick = list[0].id;
      }
    }
  } catch {
    /* sense llista: el model per defecte */
  }
  return (memo[p] = pick);
}

/** Redueix la imatge (com a molt 1536 px de costat) perquè vagi més de pressa. Torna base64 i tipus. */
async function prepare(dataUrl: string, type: "image/jpeg" | "image/png"): Promise<{ b64: string; mime: string; blob: Blob }> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const k = Math.min(1, 1536 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const ctx = c.getContext("2d")!;
  if (type === "image/jpeg") {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const out = c.toDataURL(type, 0.92);
  const blob = await (await fetch(out)).blob();
  return { b64: out.split(",")[1], mime: type, blob };
}

const PROMPT = (instruction: string) =>
  `Edit this image as follows: ${instruction.trim()}\nKeep everything else as it is (framing, subject, proportions), unless the instruction asks otherwise. Return only the edited image.`;

/** Edita la imatge i torna la nova com a data URL. */
export async function editImage(o: { dataUrl: string; instruction: string; provider: ImageProvider; signal?: AbortSignal }): Promise<{ dataUrl: string; model: string }> {
  const key = await keyOf(o.provider);
  const model = await imageModel(o.provider, key);
  if (o.provider === "gemini") {
    const src = await prepare(o.dataUrl, "image/jpeg");
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      signal: o.signal,
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: PROMPT(o.instruction) }, { inline_data: { mime_type: src.mime, data: src.b64 } }] }],
        generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
      }),
    });
    if (!res.ok) throw await imageError(o.provider, res);
    const j = (await res.json()) as { candidates?: { content?: { parts?: { text?: string; inlineData?: { mimeType: string; data: string }; inline_data?: { mime_type: string; data: string } }[] }; finishReason?: string }[]; promptFeedback?: { blockReason?: string } };
    const parts = j.candidates?.[0]?.content?.parts ?? [];
    const im = parts.find((x) => x.inlineData || x.inline_data);
    if (im) {
      const d = im.inlineData ? { mime: im.inlineData.mimeType, data: im.inlineData.data } : { mime: im.inline_data!.mime_type, data: im.inline_data!.data };
      return { dataUrl: `data:${d.mime};base64,${d.data}`, model };
    }
    const said = parts.map((x) => x.text).filter(Boolean).join(" ").trim();
    if (j.promptFeedback?.blockReason || j.candidates?.[0]?.finishReason === "SAFETY") throw new AiError("refusal", t("La IA no ha volgut fer aquest canvi a la imatge."));
    throw new AiError("other", said ? t("La IA no ha tornat cap imatge: «{said}»", { said: said.slice(0, 200) }) : t("La IA no ha tornat cap imatge. Prova-ho amb unes altres paraules."));
  }
  const src = await prepare(o.dataUrl, "image/png");
  const form = new FormData();
  form.append("model", model);
  form.append("prompt", PROMPT(o.instruction));
  form.append("image", new File([src.blob], "image.png", { type: "image/png" }));
  const res = await fetch("https://api.openai.com/v1/images/edits", { method: "POST", signal: o.signal, headers: { Authorization: `Bearer ${key}` }, body: form });
  if (!res.ok) throw await imageError(o.provider, res);
  const j = (await res.json()) as { data?: { b64_json?: string }[] };
  const b64 = j.data?.[0]?.b64_json;
  if (!b64) throw new AiError("other", t("La IA no ha tornat cap imatge. Prova-ho amb unes altres paraules."));
  return { dataUrl: `data:image/png;base64,${b64}`, model };
}

/** Els models d'imatge sovint no tenen quota gratuïta: es diu clarament. */
async function imageError(p: ImageProvider, res: Response): Promise<AiError> {
  const e = await httpError(p, res.clone());
  if (res.status === 429 || res.status === 402 || (res.status === 403 && p === "openai")) {
    const where = p === "gemini" ? "aistudio.google.com" : "platform.openai.com";
    return new AiError(e.kind, `${e.message} ${t("Editar imatges sovint no entra a la quota gratuïta: pot caldre activar la facturació a {where}.", { where })}`);
  }
  return e;
}
