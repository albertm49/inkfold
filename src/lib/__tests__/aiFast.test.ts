// @vitest-environment happy-dom
// Pensar poc: Gemini 3 demana `thinkingLevel`; si el model en rebutja un, es prova el següent i es recorda.
import { expect, it, vi } from "vitest";

vi.mock("../api", () => ({ api: { aiKeyGet: async () => "clau" }, errMsg: (e: unknown) => String(e) }));
vi.mock("../../store", () => ({ useStore: { getState: () => ({ showToast: () => {} }) } }));

const sent: unknown[] = [];
globalThis.fetch = (async (_u: string, init: RequestInit) => {
  const body = JSON.parse(String(init.body));
  const tc = body.generationConfig?.thinkingConfig;
  sent.push(tc ?? null);
  if (tc?.thinkingLevel === "minimal") return new Response(JSON.stringify({ error: { code: 400, message: "minimal not supported" } }), { status: 400 });
  const out = { language: "ca", edits: [] };
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
}) as typeof fetch;

it("prova minimal, passa a low i la propera vegada comença per low", async () => {
  localStorage.setItem("inkfold.ai.provider", "gemini");
  localStorage.setItem("inkfold.ai.model.gemini", "gemini-3.8-flash");
  const { reviewText } = await import("../ai");
  await reviewText("Hola", "auto", false);
  expect(sent).toEqual([{ thinkingLevel: "minimal" }, { thinkingLevel: "low" }]);
  sent.length = 0;
  await reviewText("Hola", "auto", false);
  expect(sent).toEqual([{ thinkingLevel: "low" }]);
});
