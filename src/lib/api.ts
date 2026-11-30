// Pont entre la interfície i el backend en Rust (src-tauri/src/lib.rs).
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import { t } from "../i18n";

export type TreeNode = { name: string; path: string; kind: "folder" | "doc" | "docx" | "pptx"; children: TreeNode[] };
export type NoteFile = { path: string; content: string; modified: number };
export type VaultInfo = { path: string; name: string };
export type SearchQuery = { folder: string; text: string; mode: "exact" | "any"; ignoreAccents: boolean; caseSensitive: boolean };
export type Hit = { line: number; before: string; matched: string; after: string; occurrence: number };
export type DocHits = { path: string; title: string; folder: string; total: number; in_title: boolean; hits: Hit[] };
export type SavedSignature = { id: string; name: string; role: string; place: string; data: string };
export type VersionInfo = { id: string; ts: string; name: string; auto: boolean; size: number };
export type { RawDoc } from "./links";
export type SearchResults = { docs: DocHits[]; total: number; files_scanned: number };

export const api = {
  lastVault: () => invoke<string | null>("last_vault"),
  openVault: (path: string) => invoke<VaultInfo>("open_vault", { path }),
  makeLibraryDir: (parent: string, name: string) => invoke<string>("make_library_dir", { parent, name }),
  closeVault: () => invoke<void>("close_vault"),
  tree: () => invoke<TreeNode[]>("list_tree"),
  read: (path: string) => invoke<string>("read_doc", { path }),
  write: (path: string, content: string) => invoke<void>("write_doc", { path, content }),
  createDoc: (folder: string, title: string, content: string) => invoke<string>("create_doc", { folder, title, content }),
  createFolder: (parent: string, name: string) => invoke<string>("create_folder", { parent, name }),
  rename: (path: string, name: string) => invoke<string>("rename_entry", { path, name }),
  move: (path: string, dest: string) => invoke<string>("move_entry", { path, dest }),
  trash: (path: string) => invoke<string>("trash_entry", { path }),
  restore: (trash: string, original: string) => invoke<string>("restore_entry", { trash, original }),
  notes: () => invoke<NoteFile[]>("list_notes"),
  createNote: (content: string) => invoke<string>("create_note", { content }),
  search: (query: SearchQuery) => invoke<SearchResults>("search_folder", { query }),
  pickFolder: async (title: string) => {
    const r = await open({ directory: true, multiple: false, title });
    return typeof r === "string" ? r : null;
  },
  pickImage: async () => {
    const r = await open({ multiple: false, title: t("Tria una imatge"), filters: [{ name: t("Imatges"), extensions: ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif"] }] });
    return typeof r === "string" ? r : null;
  },
  /** Copia una imatge al costat del document (carpeta `adjunts/`) i torna la ruta per al Markdown. */
  importAsset: (doc: string, src: string) => invoke<string>("import_asset", { doc, src }),
  saveAsset: (doc: string, name: string, data: string) => invoke<string>("save_asset", { doc, name, data }),
  /** Imatge com a URL de dades, per mostrar-la i exportar-la. */
  readAsset: (doc: string, src: string) => invoke<string>("read_asset", { doc, src }),
  listSignatures: () => invoke<SavedSignature[]>("list_signatures"),
  saveSignature: (name: string, role: string, place: string, data: string) => invoke<SavedSignature>("save_signature", { name, role, place, data }),
  deleteSignature: (id: string) => invoke<void>("delete_signature", { id }),
  listVersions: (doc: string) => invoke<VersionInfo[]>("list_versions", { doc }),
  /** Desa una versió; torna null si és igual que la darrera. `name` buit = automàtica. */
  saveVersion: (doc: string, content: string, name: string, ts: string) => invoke<VersionInfo | null>("save_version", { doc, content, name, ts }),
  readVersion: (doc: string, id: string) => invoke<string>("read_version", { doc, id }),
  deleteVersion: (doc: string, id: string) => invoke<void>("delete_version", { doc, id }),
  /** Clau de l'API del servei d'IA (Claude, ChatGPT o Gemini), desada fora de la biblioteca (buida per esborrar-la). */
  aiKeyGet: (provider: "claude" | "openai" | "gemini" = "claude") => invoke<string | null>("ai_key_get", { provider }),
  aiKeySet: (key: string, provider: "claude" | "openai" | "gemini" = "claude") => invoke<void>("ai_key_set", { key, provider }),
  /** Tots els documents amb els seus enllaços [[…]] i el frontmatter (per als backlinks i el graf). */
  linkIndex: () => invoke<import("./links").RawDoc[]>("link_index"),
  /** Després de reanomenar: els enllaços al nom antic passen a dir el nou. Torna els documents canviats. */
  rewriteLinks: (old: string, nw: string) => invoke<string[]>("rewrite_links", { old, new: nw }),
  /** Un .docx o .pptx de la biblioteca o (amb `external`) de qualsevol lloc, en base64. */
  readDocx: (path: string) => invoke<string>("read_docx", { path }),
  readExternalDocx: (path: string) => invoke<string>("read_external_docx", { path }),
  pickDocx: async () => {
    const r = await open({ multiple: false, title: t("Tria un document de Word"), filters: [{ name: t("Documents de Word"), extensions: ["docx"] }] });
    return typeof r === "string" ? r : null;
  },
  /** Diàleg «Obre un document»: Markdown, Word o text. */
  pickDocument: async () => {
    const r = await open({
      multiple: false,
      title: t("Obre un document"),
      filters: [
        { name: t("Documents (Markdown, Word, PowerPoint, text)"), extensions: ["md", "markdown", "docx", "pptx", "txt"] },
        { name: "Markdown", extensions: ["md", "markdown"] },
        { name: "Word", extensions: ["docx"] },
        { name: "PowerPoint", extensions: ["pptx"] },
      ],
    });
    return typeof r === "string" ? r : null;
  },
  readExternalText: (path: string) => invoke<string>("read_external_text", { path }),
  printPage: () => invoke<void>("print_page"),
  pickScreenColor: () => invoke<string | null>("pick_screen_color"),
  exportFile: (path: string, content: string) => invoke<void>("export_file", { path, content }),
  /** Fitxer binari (Word) en base64. */
  exportBinary: (path: string, data: string) => invoke<void>("export_binary", { path, data }),
  pickSave: async (title: string, defaultPath: string, ext: string, label: string) => {
    const r = await save({ title, defaultPath, filters: [{ name: label, extensions: [ext] }] });
    return typeof r === "string" ? r : null;
  },
  onVaultChanged: (cb: (paths: string[]) => void): Promise<UnlistenFn> =>
    listen<string[]>("vault-changed", (e) => cb(e.payload)),
};

/** Missatge d'error per mostrar. Els errors del backend (Rust) arriben en català i es tradueixen aquí. */
export const errMsg = (e: unknown) => (typeof e === "string" ? t(e) : e instanceof Error ? t(e.message) : t("Error desconegut"));
