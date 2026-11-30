// Sincronització amb Google Drive de punta a punta, amb un Drive i una biblioteca simulats.
// El que s'hi comprova sobretot és que no es perdi res: imatges, conflictes, document obert, errors a mitges.
import { beforeEach, describe, expect, it, vi } from "vitest";

type RemoteFile = { id: string; name: string; parent: string; folder: boolean; content: string; trashed: boolean; root?: boolean };
const world = {
  local: new Map<string, string>(),
  remote: new Map<string, RemoteFile>(),
  nextId: 1,
  failPut: new Set<string>(),
};
const h = (c: string) => "m" + [...c].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7).toString(16);
const synced = (rel: string) => {
  const parts = rel.split("/");
  if (parts.some((s) => !s || s.startsWith("."))) return false;
  return (parts.length >= 2 && parts[parts.length - 2] === "adjunts") || /\.(md|docx|pptx)$/i.test(rel);
};

vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (cmd: string, a: Record<string, string | null>) => {
    const L = world.local;
    switch (cmd) {
      case "drive_access_token":
        return "tok";
      case "sync_list": {
        const pre = a.folder + "/";
        return [...L.keys()].filter((p) => p.startsWith(pre) && synced(p.slice(pre.length))).map((p) => ({ path: p.slice(pre.length), md5: h(L.get(p)!), size: L.get(p)!.length }));
      }
      case "sync_free_path": {
        const p = a.path!;
        const dot = p.lastIndexOf(".");
        const [stem, ext] = [p.slice(0, dot), p.slice(dot)];
        let n = 1;
        const mk = () => (n === 1 ? `${stem} ${a.suffix}${ext}` : `${stem} ${a.suffix} ${n}${ext}`);
        while (L.has(mk())) n++;
        return mk();
      }
      case "drive_put": {
        if (world.failPut.has(a.path!)) throw "No hi ha connexió amb Google.";
        const content = L.get(a.path!)!;
        if (a.id) world.remote.get(a.id)!.content = content;
        else {
          const id = `f${world.nextId++}`;
          world.remote.set(id, { id, name: a.path!.split("/").pop()!, parent: a.parent!, folder: false, content, trashed: false });
        }
        return h(content);
      }
      case "drive_get": {
        const now = L.has(a.path!) ? h(L.get(a.path!)!) : "";
        if (a.expect != null && now !== a.expect) throw "El fitxer ha canviat mentre se sincronitzava";
        const c = world.remote.get(a.id!)!.content;
        L.set(a.path!, c);
        return h(c);
      }
      case "read_doc":
        if (!L.has(a.path!)) throw "No existeix";
        return L.get(a.path!);
      case "write_doc":
        L.set(a.path!, a.content!);
        return;
      case "trash_entry": {
        const p = a.path!;
        if (!L.has(p)) throw "No existeix";
        // Com a Rust: un document a la paperera s'hi emporta les imatges del seu `adjunts/` que fa servir.
        const dir = p.slice(0, p.lastIndexOf("/") + 1);
        for (const m of (L.get(p) ?? "").matchAll(/\]\((adjunts\/[^)]+)\)/g)) L.delete(dir + m[1]);
        L.set(".inkfold/paperera/" + p.split("/").pop(), L.get(p)!);
        L.delete(p);
        return;
      }
    }
    throw new Error("ordre desconeguda " + cmd);
  },
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: async () => null, save: async () => null }));

const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200 });
globalThis.fetch = (async (input: string, init: RequestInit = {}) => {
  const u = new URL(input);
  const m = u.pathname.match(/\/files\/([^/]+)$/);
  const method = init.method ?? "GET";
  if (method === "GET" && m) return json({ trashed: world.remote.get(m[1])?.trashed ?? true });
  if (method === "GET") {
    const q = u.searchParams.get("q")!;
    const parent = q.match(/^'([^']+)' in parents/)?.[1];
    const files = [...world.remote.values()].filter((f) => !f.trashed && (parent ? f.parent === parent : f.root));
    return json({ files: files.map((f) => ({ id: f.id, name: f.name, mimeType: f.folder ? "application/vnd.google-apps.folder" : "x", md5Checksum: f.folder ? undefined : h(f.content) })) });
  }
  if (method === "POST") {
    const b = JSON.parse(init.body as string);
    const id = `d${world.nextId++}`;
    world.remote.set(id, { id, name: b.name, parent: b.parents[0], folder: true, content: "", trashed: false, root: !!b.appProperties });
    return json({ id });
  }
  if (method === "PATCH" && m) {
    world.remote.get(m[1])!.trashed = true;
    return json({});
  }
  throw new Error("petició inesperada " + method + " " + input);
}) as typeof fetch;

const { syncDrive } = await import("../drive");
const G = "Google Drive";
const remoteByName = (name: string) => [...world.remote.values()].filter((f) => f.name === name && !f.trashed);

/** Simula un segon ordinador: mateix Drive, biblioteca buida. */
function otherComputer() {
  const saved = new Map(world.local);
  world.local = new Map();
  return () => (world.local = saved);
}

describe("sincronització amb Google Drive", () => {
  beforeEach(() => {
    world.local = new Map();
    world.remote = new Map();
    world.failPut = new Set();
  });

  it("puja i baixa les imatges dels documents", async () => {
    world.local.set(`${G}/Viatge/Diari.md`, "Hola ![F](adjunts/foto.png)");
    world.local.set(`${G}/Viatge/adjunts/foto.png`, "PNG1");
    world.local.set(`${G}/Viatge/solta.png`, "no és d'un document");
    const r = await syncDrive();
    expect(r.up).toBe(2);
    expect(remoteByName("foto.png")[0].content).toBe("PNG1");
    expect(remoteByName("adjunts")).toHaveLength(1);
    expect(remoteByName("solta.png")).toHaveLength(0);

    const back = otherComputer();
    const r2 = await syncDrive();
    expect(r2.down).toBe(2);
    expect(world.local.get(`${G}/Viatge/adjunts/foto.png`)).toBe("PNG1");
    expect(r2.downloaded).toContain(`${G}/Viatge/adjunts/foto.png`);
    back();
  });

  it("una imatge canviada als dos llocs: es queden totes dues versions", async () => {
    world.local.set(`${G}/A/adjunts/f.png`, "v1");
    await syncDrive();
    remoteByName("f.png")[0].content = "drive";
    world.local.set(`${G}/A/adjunts/f.png`, "local");
    world.local.set(`${G}/A/adjunts/f (versió de Drive).png`, "una còpia d'abans");
    const r = await syncDrive();
    expect(r.conflicts).toEqual(["A/adjunts/f.png"]);
    expect(world.local.get(`${G}/A/adjunts/f.png`)).toBe("local");
    expect(world.local.get(`${G}/A/adjunts/f (versió de Drive).png`)).toBe("una còpia d'abans");
    expect(world.local.get(`${G}/A/adjunts/f (versió de Drive) 2.png`)).toBe("drive");
    expect(remoteByName("f.png")[0].content).toBe("local");
  });

  it("no toca el document obert amb canvis sense desar", async () => {
    world.local.set(`${G}/Doc.md`, "v1");
    await syncDrive();
    remoteByName("Doc.md")[0].content = "canviat a Drive";
    const r = await syncDrive({ busy: (p) => p === `${G}/Doc.md` });
    expect(r.skipped).toBe(1);
    expect(world.local.get(`${G}/Doc.md`)).toBe("v1");
    // Quan ja no està ocupat, es baixa.
    const r2 = await syncDrive();
    expect(r2.down).toBe(1);
    expect(world.local.get(`${G}/Doc.md`)).toBe("canviat a Drive");
  });

  it("un document esborrat a l'altre ordinador va a la paperera amb les seves imatges, sense errors", async () => {
    world.local.set(`${G}/A/Doc.md`, "![F](adjunts/f.png)");
    world.local.set(`${G}/A/adjunts/f.png`, "PNG");
    await syncDrive();
    for (const f of world.remote.values()) if (!f.folder) f.trashed = true;
    const r = await syncDrive();
    expect(r.skipped).toBe(0);
    expect(world.local.has(`${G}/A/Doc.md`)).toBe(false);
    expect(world.local.get(".inkfold/paperera/Doc.md")).toBe("![F](adjunts/f.png)");
  });

  it("si una pujada falla, les altres es fan i l'estat no fa esborrar res després", async () => {
    world.local.set(`${G}/A/Doc.md`, "doc");
    world.local.set(`${G}/A/adjunts/gran.png`, "GRAN");
    world.failPut.add(`${G}/A/adjunts/gran.png`);
    const r = await syncDrive();
    expect(r.up).toBe(1);
    expect(r.skipped).toBe(1);
    const state = JSON.parse(world.local.get(".inkfold/drive.json")!);
    expect(Object.keys(state.files)).toEqual(["A/Doc.md"]);
    // A la propera, es torna a provar i puja (no es pren per esborrada a Drive).
    world.failPut.clear();
    const r2 = await syncDrive();
    expect(r2.up).toBe(1);
    expect(world.local.has(`${G}/A/adjunts/gran.png`)).toBe(true);
    expect(remoteByName("gran.png")).toHaveLength(1);
  });

  it("sense connexió, l'error es mostra", async () => {
    world.local.set(`${G}/Doc.md`, "x");
    world.failPut.add(`${G}/Doc.md`);
    await expect(syncDrive()).rejects.toThrow();
  });

  it("si es perd la carpeta de Drive, es torna a pujar tot i no s'esborra res local", async () => {
    world.local.set(`${G}/Doc.md`, "x");
    world.local.set(`${G}/adjunts/i.png`, "i");
    await syncDrive();
    for (const f of world.remote.values()) f.trashed = true;
    const r = await syncDrive();
    expect(r.removed).toBe(0);
    expect(r.up).toBe(2);
    expect(world.local.get(`${G}/Doc.md`)).toBe("x");
  });
});
