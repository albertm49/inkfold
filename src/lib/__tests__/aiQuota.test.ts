// @vitest-environment happy-dom
// Quota diària de Gemini esgotada en un model: es fa servir un altre model i es recorda fins demà.
import { beforeEach, expect, it, vi } from "vitest";

const toasts: string[] = [];
vi.mock("../api", () => ({ api: { aiKeyGet: async () => "clau" }, errMsg: (e: unknown) => String(e) }));
vi.mock("../../store", () => ({ useStore: { getState: () => ({ showToast: (m: string) => toasts.push(m) }) } }));

const calls: string[] = [];
globalThis.fetch = (async (input: string) => {
  const u = String(input);
  if (u.includes("/models?")) return new Response(JSON.stringify({ models: ["gemini-3.8-flash", "gemini-2.5-flash"].map((n) => ({ name: "models/" + n, supportedGenerationMethods: ["generateContent"] })) }));
  const m = /models\/([^:]+):generateContent/.exec(u)?.[1] ?? "?";
  calls.push(m);
  if (m === "gemini-3.8-flash")
    return new Response(JSON.stringify({ error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "You exceeded your current quota", details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] }] } }), { status: 429 });
  const out = { language: "ca", edits: [{ original: "Hola", replacement: "Hola!", reason: "x", kind: "puntuació" }] };
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
}) as typeof fetch;

beforeEach(() => {
  localStorage.setItem("inkfold.ai.provider", "gemini");
  localStorage.setItem("inkfold.ai.model.gemini", "gemini-3.8-flash");
});

it("sense quota en un model, fa servir un altre i no hi torna a gastar peticions", async () => {
  const { reviewText } = await import("../ai");
  const r = await reviewText("Hola", "auto", false);
  expect(r.edits).toHaveLength(1);
  expect(calls.filter((c) => c === "gemini-3.8-flash")).toHaveLength(1);
  expect(toasts.at(-1)).toContain("gemini-2.5-flash");
  calls.length = 0;
  await reviewText("Hola", "auto", false);
  expect(calls).toEqual(["gemini-2.5-flash"]);
});
