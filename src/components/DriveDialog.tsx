// Finestra «Google Drive»: posar la credencial de Google Cloud, connectar el compte, sincronitzar i desconnectar.
import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useState } from "react";
import { errMsg } from "../lib/api";
import { DRIVE_FOLDER, driveConnect, driveDisconnect, driveSetApiKey, driveSetClient, driveStatus, ensureDriveFolder, syncDrive, type DriveStatus, type SyncResult } from "../lib/drive";
import { t } from "../i18n";
import { useStore } from "../store";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";

export function syncSummary(r: SyncResult) {
  const parts: string[] = [];
  if (r.up) parts.push(r.up === 1 ? t("1 pujat") : t("{n} pujats", { n: r.up }));
  if (r.down) parts.push(r.down === 1 ? t("1 baixat") : t("{n} baixats", { n: r.down }));
  if (r.removed) parts.push(r.removed === 1 ? t("1 enviat a la paperera") : t("{n} enviats a la paperera", { n: r.removed }));
  if (r.skipped) parts.push(t("{n} pendents per a la propera vegada", { n: r.skipped }));
  return parts.length ? parts.join(" · ") : t("Tot al dia");
}

export function DriveDialog({ onClose }: { onClose: () => void }) {
  const [st, setSt] = useState<DriveStatus | null>(null);
  const [id, setId] = useState("");
  const [secret, setSecret] = useState("");
  const [editing, setEditing] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [keyEdit, setKeyEdit] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const refresh = () => driveStatus().then(setSt).catch((e) => setError(errMsg(e)));
  useEffect(() => {
    void refresh();
  }, []);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(null);
    }
  };
  const sync = () =>
    run(t("Sincronitzant…"), async () => {
      await ensureDriveFolder();
      const r = await syncDrive();
      await useStore.getState().refreshTree();
      setLast(syncSummary(r));
      if (r.conflicts.length) useStore.getState().showToast(t("{n} documents havien canviat als dos llocs: la versió de Drive s'ha desat al costat amb «(versió de Drive)».", { n: r.conflicts.length }));
    });

  const guide = (
    <ol className="drive-steps">
      <li>
        {t("Obre")}{" "}
        <button className="linkbtn" onClick={() => void openUrl("https://console.cloud.google.com/")}>
          console.cloud.google.com
        </button>{" "}
        {t("i crea un projecte (per exemple, «Quire Notes»).")}
      </li>
      <li>{t("A «API i serveis» → «Biblioteca», activa la «Google Drive API».")}</li>
      <li>{t("A «Pantalla de consentiment OAuth», tria «Extern», deixa-la en mode de proves i afegeix el teu correu com a usuari de prova.")}</li>
      <li>{t("A «Credencials» → «Crea credencials» → «ID de client OAuth», tria «Aplicació d'escriptori».")}</li>
      <li>{t("Copia aquí l'identificador i el secret de client que et dona.")}</li>
    </ol>
  );

  return (
    <Dialog className="modal drive-dlg" labelledBy="driveTitle" onClose={onClose}>
      <button className="xbtn" title={t("Tanca")} aria-label={t("Tanca")} onClick={onClose}>
        <Icon name="x" />
      </button>
      <h2 id="driveTitle">Google Drive</h2>
      <p className="muted">{t("La carpeta «{f}» de la biblioteca es guarda també a la carpeta «Quire Notes» del teu Drive: els documents, les seves imatges i els fitxers de Word i PowerPoint. Quire Notes només pot veure els fitxers que hi crea ella mateixa i els que triïs tu amb «Obre des de Google Drive».", { f: DRIVE_FOLDER })}</p>

      {!st ? (
        <p className="hint">{t("Carregant…")}</p>
      ) : !st.configured || editing ? (
        <div className="drive-sec">
          <h3 className="psec">{t("1. La credencial de Google (només el primer cop)")}</h3>
          <p className="hint">{t("Google demana que cada app tingui una identificació pròpia. És gratuïta i només cal fer-ho una vegada:")}</p>
          {guide}
          <label className="field">
            {t("Identificador de client")}
            <input type="text" value={id} placeholder="1234567890-abc….apps.googleusercontent.com" spellCheck={false} onChange={(e) => setId(e.target.value)} />
          </label>
          <label className="field">
            {t("Secret de client")}
            <input type="password" value={secret} placeholder="GOCSPX-…" spellCheck={false} onChange={(e) => setSecret(e.target.value)} />
          </label>
          <div className="mfoot">
            <span className="muted">{t("Es desa en aquest ordinador, fora de la biblioteca.")}</span>
            <div style={{ display: "flex", gap: 8 }}>
              {editing && (
                <button className="btn ghost" onClick={() => setEditing(false)}>
                  {t("Cancel·la")}
                </button>
              )}
              <button
                className="btn"
                disabled={!id.trim() || !!busy}
                onClick={() =>
                  void run(t("Desant…"), async () => {
                    await driveSetClient(id, secret);
                    setEditing(false);
                    await refresh();
                  })
                }
              >
                {t("Desa")}
              </button>
            </div>
          </div>
        </div>
      ) : !st.connected ? (
        <div className="drive-sec">
          <h3 className="psec">{t("2. Connecta el teu compte")}</h3>
          <p className="hint">{t("S'obrirà el navegador perquè entris amb el teu compte de Google i donis permís a Quire Notes. Després torna aquí.")}</p>
          <div className="mfoot">
            <button className="linkbtn" onClick={() => setEditing(true)}>
              {t("Canvia la credencial")}
            </button>
            <button
              className="btn"
              disabled={!!busy}
              onClick={() =>
                void run(t("Esperant el navegador…"), async () => {
                  await driveConnect();
                  await refresh();
                  await sync();
                })
              }
            >
              <Icon name="cloud" /> {busy ?? t("Connecta amb Google")}
            </button>
          </div>
        </div>
      ) : (
        <div className="drive-sec">
          <p className="drive-ok">
            <Icon name="check" /> {st.email ? t("Connectat com a {email}", { email: st.email }) : t("Connectat")}
          </p>
          <p className="hint">{t("Es sincronitza sol cada dos minuts i quan tornes a l'app. Si un document canvia als dos llocs alhora, no es perd res: la versió de Drive es desa al costat.")}</p>
          {last && <p className="hint" role="status">{t("Última sincronització: {s}", { s: last })}</p>}
          <div className="mfoot">
            <button
              className="btn ghost danger"
              disabled={!!busy}
              onClick={() =>
                void run(t("Desconnectant…"), async () => {
                  await driveDisconnect();
                  await refresh();
                })
              }
            >
              {t("Desconnecta")}
            </button>
            <button className="btn" disabled={!!busy} onClick={() => void sync()}>
              <Icon name="cloud" /> {busy ?? t("Sincronitza ara")}
            </button>
          </div>
          <h3 className="psec drive-pick">{t("Obrir fitxers del teu Drive")}</h3>
          {st.has_api_key && !keyEdit ? (
            <>
              <p className="hint">{t("Pots triar documents del teu Drive, també els que t'han compartit: Quire Notes en fa una còpia a la biblioteca. Només veu els fitxers que triïs.")}</p>
              <div className="mfoot">
                <button className="linkbtn" onClick={() => setKeyEdit(true)}>
                  {t("Canvia la clau de l'API")}
                </button>
                <button
                  className="btn"
                  disabled={!!busy}
                  onClick={() => {
                    onClose();
                    void useStore.getState().openFromDrive();
                  }}
                >
                  <Icon name="open" /> {t("Obre des de Google Drive…")}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="hint">{t("Per triar fitxers del teu Drive (també els compartits amb tu), Google demana una clau de l'API del teu projecte. És gratuïta:")}</p>
              <ol className="drive-steps">
                <li>{t("Al mateix projecte de console.cloud.google.com, a «API i serveis» → «Biblioteca», activa la «Google Picker API».")}</li>
                <li>{t("A «Credencials» → «Crea credencials» → «Clau d'API». Per seguretat, a «Restriccions de l'API» limita-la a la «Google Picker API».")}</li>
                <li>{t("Copia-la aquí.")}</li>
              </ol>
              <label className="field">
                {t("Clau de l'API")}
                <input type="password" value={apiKey} placeholder="AIza…" spellCheck={false} autoComplete="off" onChange={(e) => setApiKey(e.target.value)} />
              </label>
              <div className="mfoot">
                <span className="muted">{t("Es desa en aquest ordinador, fora de la biblioteca.")}</span>
                <div style={{ display: "flex", gap: 8 }}>
                  {keyEdit && (
                    <button className="btn ghost" onClick={() => setKeyEdit(false)}>
                      {t("Cancel·la")}
                    </button>
                  )}
                  {keyEdit && st.has_api_key && (
                    <button
                      className="btn ghost danger"
                      disabled={!!busy}
                      onClick={() =>
                        void run(t("Desant…"), async () => {
                          await driveSetApiKey("");
                          setKeyEdit(false);
                          await refresh();
                        })
                      }
                    >
                      {t("Treu la clau")}
                    </button>
                  )}
                  <button
                    className="btn"
                    disabled={!apiKey.trim() || !!busy}
                    onClick={() =>
                      void run(t("Desant…"), async () => {
                        await driveSetApiKey(apiKey);
                        setApiKey("");
                        setKeyEdit(false);
                        await refresh();
                      })
                    }
                  >
                    {t("Desa")}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
      {error && (
        <p className="hint err" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  );
}
