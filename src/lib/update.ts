// Actualitzacions automàtiques: en obrir l'app (només a la versió instal·lada) es mira si hi ha una versió nova
// publicada a GitHub. Si n'hi ha, un avís ho diu i, si la persona vol, es baixa, es comprova la signatura i
// l'app es reinicia. Res s'instal·la sense que ho demani.
import { useStore } from "../store";
import { t } from "../i18n";

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function checkForUpdate(manual = false) {
  const toast = useStore.getState().showToast;
  if (!isTauri() || (!import.meta.env.PROD && !manual)) return;
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    const up = await check();
    if (!up) {
      if (manual) toast(t("Ja tens la darrera versió de Quire Notes."));
      return;
    }
    toast(
      t("Hi ha una versió nova de Quire Notes ({v}).", { v: up.version }),
      t("Actualitza i reinicia"),
      async () => {
        try {
          toast(t("Baixant la versió nova…"), undefined, undefined, false, true);
          await up.downloadAndInstall();
          const { relaunch } = await import("@tauri-apps/plugin-process");
          await relaunch();
        } catch (e) {
          toast(t("No s'ha pogut actualitzar: {e}", { e: String(e) }), undefined, undefined, true);
        }
      },
      false,
      true,
    );
  } catch (e) {
    // Sense connexió, o encara no hi ha cap versió publicada: només es diu si s'ha demanat.
    if (manual) toast(t("No s'ha pogut comprovar si hi ha versions noves: {e}", { e: String(e) }), undefined, undefined, true);
  }
}
