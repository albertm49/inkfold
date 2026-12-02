import { Logo } from "./Logo";
import { useState } from "react";
import { api } from "../lib/api";
import { writeSample } from "../lib/sample";
import { useStore } from "../store";
import { currentLang, LANGS, setLang, t } from "../i18n";

export function Welcome() {
  const openVault = useStore((s) => s.openVault);
  const fail = useStore((s) => s.fail);
  const [busy, setBusy] = useState(false);

  const openExisting = async () => {
    const p = await api.pickFolder(t("Tria la carpeta de la teva biblioteca"));
    if (p) await openVault(p);
  };

  const createSample = async () => {
    const parent = await api.pickFolder(t("On vols crear la biblioteca d'exemple?"));
    if (!parent) return;
    setBusy(true);
    try {
      // Es crea una subcarpeta nova perquè no es barregi amb els teus fitxers.
      const root = await api.makeLibraryDir(parent, "Biblioteca Quire Notes");
      await api.openVault(root);
      await writeSample(api);
      await openVault(root);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="welcome">
      <div className="wcard">
        <Logo />
        <h1>{t("Benvinguda a Quire Notes")}</h1>
        <p>
          {t(
            "Quire Notes treballa amb una carpeta normal del teu ordinador. Cada document és un fitxer Markdown que pots obrir amb qualsevol altre programa, copiar o sincronitzar com vulguis.",
          )}
        </p>
        <div className="wacts">
          <button className="btn big" onClick={openExisting} disabled={busy}>
            {t("Obre una carpeta")}
          </button>
          <button className="btn big ghost" onClick={createSample} disabled={busy}>
            {busy ? t("Creant…") : t("Crea una biblioteca d'exemple")}
          </button>
        </div>
        <div className="hint">
          {t(
            "La biblioteca d'exemple es crea dins d'una carpeta nova anomenada «Biblioteca Quire Notes», amb uns quants documents i notes per provar l'editor, les notes ràpides i la cerca.",
          )}
        </div>
        <div className="seg sm wlang" role="group" aria-label={t("Idioma")}>
          {LANGS.map(([l, name]) => (
            <button
              key={l}
              type="button"
              lang={l}
              className={currentLang() === l ? "on" : ""}
              aria-pressed={currentLang() === l}
              onClick={() => {
                if (currentLang() === l) return;
                setLang(l);
                location.reload();
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
