// Sincronització amb Google Drive, amb el permís limitat (`drive.file`).
// La carpeta «Google Drive» de la biblioteca es correspon amb una carpeta «Quire Notes» al Drive de l'usuari
// (creada per l'app). Els documents continuen sent .md locals (la font de veritat): es pugen quan canvien
// i es baixen quan han canviat a Drive. Compte: amb aquest permís, Quire Notes només veu els fitxers que ella
// mateixa ha creat a Drive; un fitxer que l'usuari hi posi des del web no apareix.
// També les imatges dels documents (carpetes `adjunts/`) i els .docx i .pptx; les pujades i baixades les fa
// Rust (`src-tauri/src/syncfiles.rs`). L'estat de l'última sincronització (l'MD5 de cada fitxer) es desa a
// `.inkfold/drive.json`.
import { invoke } from "@tauri-apps/api/core";
import { api } from "./api";
import { t } from "../i18n";

export const DRIVE_FOLDER = "Google Drive";
const STATE_PATH = ".inkfold/drive.json";
const API = "https://www.googleapis.com/drive/v3";
const FOLDER_MIME = "application/vnd.google-apps.folder";

export type DriveStatus = { configured: boolean; connected: boolean; email: string; client_id: string; has_api_key: boolean };
export const driveStatus = () => invoke<DriveStatus>("drive_status");
export const driveSetClient = (clientId: string, clientSecret: string) => invoke<void>("drive_set_client", { clientId, clientSecret });
/** La clau de l'API de Google de l'usuari (per al selector de fitxers). Buida, la treu. */
export const driveSetApiKey = (apiKey: string) => invoke<void>("drive_set_api_key", { apiKey });
/** Obre el selector de Google al navegador; torna els fitxers triats, ja baixats a una carpeta temporal. */
export const drivePick = (locale: string) => invoke<{ paths: string[]; skipped: string[] }>("drive_pick", { locale });
export const driveConnect = () => invoke<string>("drive_connect");
export const driveDisconnect = () => invoke<void>("drive_disconnect");
const token = () => invoke<string>("drive_access_token");

/* ---------- Quins fitxers ---------- */

/** Es sincronitzen els documents (.md), els Word i PowerPoint i tot el que hi ha a les carpetes `adjunts/`
 *  (les imatges i signatures dels documents). Igual que `is_synced` a `src-tauri/src/syncfiles.rs`. */
export function isSynced(rel: string): boolean {
  const parts = rel.split("/");
  if (parts.some((s) => !s || s.startsWith(".") || s.endsWith(".inkfold-tmp"))) return false;
  const inAssets = parts.length >= 2 && parts[parts.length - 2] === "adjunts";
  return inAssets || /\.(md|docx|pptx)$/i.test(parts[parts.length - 1]);
}

/* ---------- Què cal fer amb cada fitxer ---------- */

export type Action = { path: string; kind: "upload" | "download" | "conflict" | "trashLocal" | "trashRemote" | "same" };

/** `local` i `remote`: MD5 de cada fitxer (ruta relativa a la carpeta); `last`: l'MD5 de l'última sincronització. */
export function planSync(local: Map<string, string>, remote: Map<string, string>, last: Map<string, string>): Action[] {
  const out: Action[] = [];
  for (const path of new Set([...local.keys(), ...remote.keys()])) {
    const L = local.get(path);
    const R = remote.get(path);
    const S = last.get(path);
    let kind: Action["kind"];
    if (L && R) kind = L === R ? "same" : S === R ? "upload" : S === L ? "download" : "conflict";
    // Esborrat en un costat: s'esborra a l'altre, tret que allà hagi canviat (llavors guanya el canvi).
    else if (L) kind = S && S === L ? "trashLocal" : "upload";
    else kind = S && S === R ? "trashRemote" : "download";
    out.push({ path, kind });
  }
  return out;
}

/* ---------- API de Drive ---------- */

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${await token()}`, ...(init.headers || {}) } });
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new Error(t("Google Drive ha refusat la petició. Prova de desconnectar-lo i tornar-lo a connectar."));
    throw new Error(t("Google Drive ha tornat un error ({code}).", { code: res.status }));
  }
  return res;
}

type RFile = { id: string; name: string; mimeType: string; md5Checksum?: string };
const q = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

async function list(query: string): Promise<RFile[]> {
  const out: RFile[] = [];
  let page = "";
  do {
    const u = `${API}/files?q=${encodeURIComponent(query)}&fields=${encodeURIComponent("nextPageToken,files(id,name,mimeType,md5Checksum)")}&pageSize=1000${page ? `&pageToken=${page}` : ""}`;
    const j = (await (await call(u)).json()) as { files: RFile[]; nextPageToken?: string };
    out.push(...j.files);
    page = j.nextPageToken ?? "";
  } while (page);
  return out;
}

async function createFolder(name: string, parent: string, root = false): Promise<string> {
  const body = { name, mimeType: FOLDER_MIME, parents: [parent], ...(root ? { appProperties: { inkfold: "root" } } : {}) };
  const r = (await (await call(`${API}/files?fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json()) as { id: string };
  return r.id;
}

/* ---------- Sincronitzar ---------- */

type State = { root?: string; files: Record<string, string> };

async function readState(): Promise<State> {
  try {
    const j = JSON.parse(await api.read(STATE_PATH)) as State;
    return { root: j.root, files: j.files ?? {} };
  } catch {
    return { files: {} };
  }
}

type LocalFile = { path: string; md5: string; size: number };
const syncList = (folder: string) => invoke<LocalFile[]>("sync_list", { folder });
const freePath = (path: string, suffix: string) => invoke<string>("sync_free_path", { path, suffix });
/** Pujada i baixada: les fa Rust directament del disc (les imatges poden ser grans). Tornen l'MD5. */
const put = async (path: string, parent: string | null, id: string | null) => invoke<string>("drive_put", { token: await token(), path, parent, id });
const get = async (id: string, path: string, expect: string | null) => invoke<string>("drive_get", { token: await token(), id, path, expect });

export type SyncResult = { up: number; down: number; conflicts: string[]; removed: number; downloaded: string[]; skipped: number };
export type SyncOptions = {
  /** Cert si el fitxer (ruta de la biblioteca) no s'ha de tocar ara: el document obert amb canvis sense desar. */
  busy?: (path: string) => boolean;
};

let running: Promise<SyncResult> | null = null;

/** Sincronitza la carpeta «Google Drive» de la biblioteca amb la carpeta «Quire Notes» de Drive. */
export function syncDrive(opts: SyncOptions = {}): Promise<SyncResult> {
  running ??= doSync(opts).finally(() => (running = null));
  return running;
}

/* Com s'evita perdre res:
   - Mai no s'esborra del tot: el que s'esborra en un costat va a la paperera de l'altre (la de Quire Notes o la de Drive).
   - Si un fitxer ha canviat als dos llocs, la versió de Drive es desa al costat amb un nom lliure
     («Nom (versió de Drive).md», «foto (versió de Drive).png»…) i la local es puja.
   - Abans d'escriure una baixada, Rust comprova que el fitxer local és el mateix que quan es va decidir;
     si l'usuari hi ha escrit mentrestant, no es toca i es mira a la propera vegada.
   - El document obert amb canvis sense desar no es baixa ni s'esborra.
   - L'estat (`.inkfold/drive.json`) es desa encara que la sincronització falli a mitges: el que s'ha fet
     queda apuntat i el que no, conserva l'estat anterior. Un fitxer sense estat mai no s'esborra. */
async function doSync(opts: SyncOptions): Promise<SyncResult> {
  const st = await readState();
  // 1. La carpeta arrel a Drive (la de l'app, o una de nova si s'ha esborrat).
  let root = st.root;
  if (root) {
    const meta = await call(`${API}/files/${root}?fields=trashed`)
      .then((r) => r.json() as Promise<{ trashed: boolean }>)
      .catch(() => null);
    if (!meta || meta.trashed) root = undefined;
  }
  if (!root) {
    const found = await list(`mimeType='${FOLDER_MIME}' and appProperties has { key='inkfold' and value='root' } and trashed=false`);
    root = found[0]?.id ?? (await createFolder("Quire Notes", "root", true));
    // Carpeta arrel nova: l'estat anterior no hi té res a veure (si no, es prendria tot per esborrat a Drive).
    if (root !== st.root) st.files = {};
  }

  // 2. El que hi ha a Drive (recursiu): ruta → fitxer, i les carpetes.
  const remote = new Map<string, RFile>();
  const folders = new Map<string, string>([["", root]]);
  const walk = async (id: string, prefix: string) => {
    for (const f of await list(`'${q(id)}' in parents and trashed=false`)) {
      const p = prefix ? `${prefix}/${f.name}` : f.name;
      if (f.mimeType === FOLDER_MIME) {
        folders.set(p, f.id);
        await walk(f.id, p);
      } else if (f.md5Checksum && isSynced(p) && !remote.has(p)) remote.set(p, f);
    }
  };
  await walk(root, "");

  // 3. El que hi ha a la biblioteca (Rust en calcula l'MD5).
  const local = new Map((await syncList(DRIVE_FOLDER)).map((f) => [f.path, f.md5]));

  // 4. Què cal fer, i fer-ho. Primer els documents i després els adjunts.
  const remoteMd5 = new Map([...remote].map(([p, f]) => [p, f.md5Checksum!]));
  const plan = planSync(local, remoteMd5, new Map(Object.entries(st.files)));
  plan.sort((a, b) => Number(a.path.includes("adjunts/")) - Number(b.path.includes("adjunts/")) || a.path.localeCompare(b.path));
  const res: SyncResult = { up: 0, down: 0, conflicts: [], removed: 0, downloaded: [], skipped: 0 };
  const files: Record<string, string> = {};
  for (const a of plan) if (st.files[a.path]) files[a.path] = st.files[a.path];
  const folderFor = async (rel: string) => {
    const parts = rel.split("/").slice(0, -1);
    let acc = "";
    for (const seg of parts) {
      const next = acc ? `${acc}/${seg}` : seg;
      if (!folders.has(next)) folders.set(next, await createFolder(seg, folders.get(acc)!));
      acc = next;
    }
    return folders.get(acc)!;
  };
  const full = (rel: string) => `${DRIVE_FOLDER}/${rel}`;
  let firstError: unknown = null;
  try {
    for (const a of plan) {
      const r = remote.get(a.path);
      const L = local.get(a.path) ?? "";
      if (opts.busy?.(full(a.path)) && a.kind !== "same" && a.kind !== "upload" && a.kind !== "trashRemote") {
        res.skipped++;
        continue;
      }
      try {
        switch (a.kind) {
          case "same":
            files[a.path] = L;
            break;
          case "upload":
            files[a.path] = await put(full(a.path), r ? null : await folderFor(a.path), r?.id ?? null);
            res.up++;
            break;
          case "download":
            files[a.path] = await get(r!.id, full(a.path), L);
            res.down++;
            res.downloaded.push(full(a.path));
            break;
          case "conflict": {
            // Les dues versions han canviat: la de Drive es desa al costat (amb un nom lliure) i la local es puja.
            const copy = await freePath(full(a.path), `(${t("versió de Drive")})`);
            await get(r!.id, copy, "");
            files[a.path] = await put(full(a.path), null, r!.id);
            res.conflicts.push(a.path);
            break;
          }
          case "trashLocal":
            // Si ja no hi és (un document a la paperera s'hi emporta les seves imatges), no passa res.
            await api.trash(full(a.path)).catch((e) => {
              if (e !== "No existeix") throw e;
            });
            delete files[a.path];
            res.removed++;
            break;
          case "trashRemote":
            await call(`${API}/files/${r!.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) });
            delete files[a.path];
            res.removed++;
            break;
        }
      } catch (e) {
        // Un fitxer que falla no atura els altres; es tornarà a provar a la propera sincronització.
        console.warn("Google Drive", a.path, e);
        firstError ??= e;
        res.skipped++;
      }
    }
  } finally {
    await api.write(STATE_PATH, JSON.stringify({ root, files }, null, 1));
  }
  // Si no ha anat bé res del que calia fer, l'error es mostra (per exemple, sense connexió).
  const done = res.up + res.down + res.removed + res.conflicts.length;
  if (firstError && !done) throw firstError instanceof Error ? firstError : new Error(t(String(firstError)));
  return res;
}

/** Prepara la carpeta local la primera vegada. */
export async function ensureDriveFolder() {
  const tree = await api.tree();
  if (!tree.some((n) => n.kind === "folder" && n.path === DRIVE_FOLDER)) await api.createFolder("", DRIVE_FOLDER);
}
