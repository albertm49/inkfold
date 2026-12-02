// Vista de l'orador en una segona finestra (per a una segona pantalla): la presentació va a pantalla
// completa a la finestra principal (al projector) i aquesta finestra mostra la diapositiva d'ara, la següent,
// les notes i el temps. Les dues finestres parlen amb esdeveniments de Tauri.
import type { DeckCfg, Slide } from "./slides";
import { t } from "../i18n";

export type SpeakerState = { slides: Slide[]; cfg: DeckCfg; i: number; doc: string; t0: number };
export const SPEAKER_LABEL = "speaker";
export const EV_STATE = "inkfold:speaker-state";
export const EV_GO = "inkfold:speaker-go";
export const EV_READY = "inkfold:speaker-ready";
export const EV_CLOSE = "inkfold:speaker-close";

export const inTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Obre (o porta al davant) la finestra de la vista de l'orador. */
export async function openSpeakerWindow() {
  const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
  const old = await WebviewWindow.getByLabel(SPEAKER_LABEL);
  if (old) {
    await old.setFocus();
    return;
  }
  const w = new WebviewWindow(SPEAKER_LABEL, { url: "index.html#speaker", title: `Quire Notes · ${t("Vista de l'orador")}`, width: 1180, height: 760, minWidth: 640, minHeight: 420 });
  await new Promise<void>((res, rej) => {
    void w.once("tauri://created", () => res());
    void w.once("tauri://error", (e) => rej(new Error(String(e.payload))));
  });
}

export async function closeSpeakerWindow() {
  if (!inTauri()) return;
  try {
    const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
    const w = await WebviewWindow.getByLabel(SPEAKER_LABEL);
    await w?.close();
  } catch {
    /* ja estava tancada */
  }
}
