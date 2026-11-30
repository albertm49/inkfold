// Sincronització amb Google Drive, amb el permís limitat (`drive.file`).
// La carpeta «Google Drive» de la biblioteca es correspon amb una carpeta «Inkfold» al Drive de l'usuari
// (creada per l'app). Els documents continuen sent .md locals (la font de veritat): es pugen quan canvien
// i es baixen quan han canviat a Drive. Compte: amb aquest permís, Inkfold només veu els fitxers que ella
// mateixa ha creat a Drive; un fitxer que l'usuari hi posi des del web no apareix.
// L'estat de l'última sincronització (l'MD5 de cada fitxer) es desa a `.inkfold/drive.json`.
import { invoke } from "@tauri-apps/api/core";
import { api } from "./api";
import { t } from "../i18n";

export const DRIVE_FOLDER = "Google Drive";
const STATE_PATH = ".inkfold/drive.json";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const FOLDER_MIME = "application/vnd.google-apps.folder";

export type DriveStatus = { configured: boolean; connected: boolean; email: string; client_id: string };
export const driveStatus = () => invoke<DriveStatus>("drive_status");
export const driveSetClient = (clientId: string, clientSecret: string) => invoke<void>("drive_set_client", { clientId, clientSecret });
export const driveConnect = () => invoke<string>("drive_connect");
export const driveDisconnect = () => invoke<void>("drive_disconnect");
const token = () => invoke<string>("drive_access_token");

/* ---------- MD5 (Drive dona l'MD5 de cada fitxer: així es compara sense baixar-lo) ---------- */

export function md5(str: string): string {
  const bytes = new TextEncoder().encode(str);
  const n = ((bytes.length + 8) >>> 6) + 1;
  const w = new Uint32Array(n * 16);
  for (let i = 0; i < bytes.length; i++) w[i >> 2] |= bytes[i] << ((i % 4) * 8);
  w[bytes.length >> 2] |= 0x80 << ((bytes.length % 4) * 8);
  w[n * 16 - 2] = (bytes.length * 8) >>> 0;
  w[n * 16 - 1] = Math.floor((bytes.length * 8) / 2 ** 32);
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let o = 0; o < w.length; o += 16) {
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      let f: number, g: number;
      if (i < 16) (f = (b & c) | (~b & d)), (g = i);
      else if (i < 32) (f = (d & b) | (~d & c)), (g = (5 * i + 1) % 16);
      else if (i < 48) (f = b ^ c ^ d), (g = (3 * i + 5) % 16);
      else (f = c ^ (b | ~d)), (g = (7 * i) % 16);
      const tmp = d;
      d = c;
      c = b;
      const x = (a + f + K[i] + w[o + g]) >>> 0;
      const s = S[(i >> 4) * 4 + (i % 4)];
      b = (b + ((x << s) | (x >>> (32 - s)))) >>> 0;
      a = tmp;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }
  return [a0, b0, c0, d0].map((v) => [0, 8, 16, 24].map((s) => ((v >>> s) & 255).toString(16).padStart(2, "0")).join("")).join("");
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

async function upload(content: string, name: string, parent: string | null, id: string | null): Promise<string> {
  if (id) {
    const r = await call(`${UPLOAD}/files/${id}?uploadType=media&fields=md5Checksum`, { method: "PATCH", headers: { "Content-Type": "text/markdown; charset=UTF-8" }, body: content });
    return ((await r.json()) as { md5Checksum: string }).md5Checksum;
  }
  const b = "inkfold" + Math.random().toString(36).slice(2);
  const meta = JSON.stringify({ name, parents: [parent], mimeType: "text/markdown" });
  const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: text/markdown; charset=UTF-8\r\n\r\n${content}\r\n--${b}--`;
  const r = await call(`${UPLOAD}/files?uploadType=multipart&fields=md5Checksum`, { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${b}` }, body });
  return ((await r.json()) as { md5Checksum: string }).md5Checksum;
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

export type SyncResult = { up: number; down: number; conflicts: string[]; removed: number };

let running: Promise<SyncResult> | null = null;

/** Sincronitza la carpeta «Google Drive» de la biblioteca amb la carpeta «Inkfold» de Drive. */
export function syncDrive(): Promise<SyncResult> {
  running ??= doSync().finally(() => (running = null));
  return running;
}

async function doSync(): Promise<SyncResult> {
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
    const found = await list(`mimeType='${FOLDER_MIME}' and name='Inkfold' and appProperties has { key='inkfold' and value='root' } and trashed=false`);
    root = found[0]?.id ?? (await createFolder("Inkfold", "root", true));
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
      } else if (/\.md$/i.test(f.name)) remote.set(p, f);
    }
  };
  await walk(root, "");

  // 3. El que hi ha a la biblioteca.
  const local = new Map<string, string>();
  const content = new Map<string, string>();
  const tree = await api.tree();
  const top = tree.find((n) => n.kind === "folder" && n.path === DRIVE_FOLDER);
  const collect = async (nodes: typeof tree) => {
    for (const n of nodes) {
      if (n.kind === "folder") await collect(n.children);
      else if (n.kind === "doc") {
        const rel = n.path.slice(DRIVE_FOLDER.length + 1);
        const c = await api.read(n.path);
        content.set(rel, c);
        local.set(rel, md5(c));
      }
    }
  };
  if (top) await collect(top.children);

  // 4. Què cal fer, i fer-ho.
  const remoteMd5 = new Map([...remote].map(([p, f]) => [p, f.md5Checksum ?? ""]));
  const plan = planSync(local, remoteMd5, new Map(Object.entries(st.files)));
  const res: SyncResult = { up: 0, down: 0, conflicts: [], removed: 0 };
  const files: Record<string, string> = {};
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
  const name = (rel: string) => rel.split("/").pop()!;
  const download = async (rel: string, as = rel) => {
    const text = await (await call(`${API}/files/${remote.get(rel)!.id}?alt=media`)).text();
    await api.write(`${DRIVE_FOLDER}/${as}`, text);
    return md5(text);
  };
  for (const a of plan) {
    const r = remote.get(a.path);
    switch (a.kind) {
      case "same":
        files[a.path] = local.get(a.path)!;
        break;
      case "upload":
        files[a.path] = await upload(content.get(a.path)!, name(a.path), r ? null : await folderFor(a.path), r?.id ?? null);
        res.up++;
        break;
      case "download":
        files[a.path] = await download(a.path);
        res.down++;
        break;
      case "conflict": {
        // Les dues versions han canviat: la de Drive es desa al costat i la local es puja. No es perd res.
        const copy = a.path.replace(/\.md$/i, ` (${t("versió de Drive")}).md`);
        await download(a.path, copy);
        files[a.path] = await upload(content.get(a.path)!, name(a.path), null, r!.id);
        res.conflicts.push(a.path);
        break;
      }
      case "trashLocal":
        await api.trash(`${DRIVE_FOLDER}/${a.path}`);
        res.removed++;
        break;
      case "trashRemote":
        await call(`${API}/files/${r!.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) });
        res.removed++;
        break;
    }
  }
  await api.write(STATE_PATH, JSON.stringify({ root, files }, null, 1));
  return res;
}

/** Prepara la carpeta local la primera vegada. */
export async function ensureDriveFolder() {
  const tree = await api.tree();
  if (!tree.some((n) => n.kind === "folder" && n.path === DRIVE_FOLDER)) await api.createFolder("", DRIVE_FOLDER);
}
