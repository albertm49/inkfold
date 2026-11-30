// Paleta d'ordres (⌘K): totes les accions de Inkfold, cercables pel nom.
// Si una funció no té botó a la vista, aquí sempre es pot trobar.
import { useMemo, useRef, useState } from "react";
import { fold } from "../lib/doc";
import type { TreeNode } from "../lib/api";
import { api } from "../lib/api";
import { currentLang, LANGS, setLang, t } from "../i18n";
import { useStore } from "../store";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { INSERT_ITEMS } from "./InsertMenu";

type Cmd = { id: string; label: string; group: string; hint?: string; icon: string; run: () => void; detail?: string };

function docs(nodes: TreeNode[], out: { path: string; name: string; folder: string }[] = [], folder = "") {
  for (const n of nodes) {
    if (n.kind === "doc") out.push({ path: n.path, name: n.name, folder });
    else docs(n.children, out, n.path);
  }
  return out;
}

export function CommandPalette() {
  const s = useStore();
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const close = () => useStore.setState({ palette: false });
  const ed = s.editor;
  const inDoc = !!s.current && !!ed;

  const cmds = useMemo<Cmd[]>(() => {
    const c: Cmd[] = [
      { id: "new", label: "Document nou", group: "Accions", hint: "⌘N", icon: "plus", run: () => void s.newDoc() },
      { id: "slides", label: "Presentació nova (diapositives)", group: "Accions", icon: "slides", run: () => void s.newSlides() },
      { id: "folder", label: "Carpeta nova", group: "Accions", icon: "fplus", run: () => void s.newFolder() },
      { id: "note", label: "Nota ràpida", group: "Accions", hint: "⌘J", icon: "note", run: () => useStore.setState({ capture: true }) },
      { id: "search", label: "Cerca a la carpeta", group: "Accions", hint: "⌘⇧F", icon: "search", run: () => useStore.setState({ mode: "search", focus: false }) },
      { id: "open", label: "Obre un document… (Markdown, Word o PowerPoint)", group: "Accions", hint: "⌘O", icon: "open", run: () => void s.openFromDisk() },
      { id: "docx", label: "Importa un document de Word (.docx)…", group: "Accions", icon: "word", run: async () => {
          const f = await api.pickDocx();
          if (f) await s.importDocx({ external: f });
        } },
      { id: "lib", label: "Mostra la biblioteca", group: "Accions", icon: "files", run: () => s.setMode("docs") },
      { id: "graph", label: "Graf de la biblioteca", group: "Accions", hint: "⌘⇧G", icon: "graph", run: () => useStore.setState({ mode: "graph", focus: false }) },
      { id: "keys", label: "Dreceres de teclat", group: "Ajuda", icon: "keyboard", run: () => useStore.setState({ shortcuts: true }) },
      ...LANGS.filter(([l]) => l !== currentLang()).map(([l, name]) => ({
        id: `lang-${l}`,
        label: `${t("Idioma de la interfície")}: ${name}`,
        group: "Aparença",
        icon: "type",
        run: () =>
          void s.flush().then(() => {
            setLang(l);
            location.reload();
          }),
      })),
      { id: "theme", label: "Canvia entre tema clar i fosc", group: "Aparença", icon: "moon", run: () => s.toggleTheme() },
      { id: "focus", label: s.focus ? "Surt del mode enfocament" : "Mode enfocament", group: "Aparença", hint: "⌘.", icon: "focus", run: () => useStore.setState({ focus: !s.focus }) },
    ];
    if (s.current && s.currentKind === "slides") {
      const ev = (name: string, detail?: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));
      c.push(
        { id: "s-present", label: "Presenta des d'aquesta diapositiva", group: "Presentació", hint: "⌘⏎", icon: "play", run: () => ev("inkfold:present", "here") },
        { id: "s-present0", label: "Presenta des del principi", group: "Presentació", hint: "⌘⇧⏎", icon: "play", run: () => ev("inkfold:present", "start") },
        { id: "s-add", label: "Diapositiva nova", group: "Presentació", icon: "plus", run: () => ev("inkfold:slide-add") },
        { id: "s-box", label: "Caixa de text lliure", group: "Presentació", icon: "textbox", run: () => ev("inkfold:slide-box") },
        { id: "s-img", label: "Imatge a la diapositiva", group: "Presentació", icon: "image", run: () => ev("inkfold:slide-image") },
        { id: "s-pptx", label: "Exporta a PowerPoint (.pptx)", group: "Presentació", icon: "download", run: () => ev("inkfold:slide-export", "pptx") },
        { id: "s-pdf", label: "Exporta a PDF", group: "Presentació", icon: "download", run: () => ev("inkfold:slide-export", "pdf") },
        { id: "s-design", label: "Panell: Disseny de la presentació", group: "Presentació", icon: "slides", run: () => s.setInspector("page") },
        { id: "s-ai", label: "IA: proposa un disseny o escriu diapositives", group: "IA", icon: "sparkle", run: () => s.setInspector("ai") },
      );
    }
    if (inDoc && ed) {
      const ch = () => ed.chain().focus();
      c.push(
        { id: "flow", label: "Vista Flux", group: "Document", icon: "paragraph", run: () => s.setView("flow") },
        { id: "page", label: "Vista Pàgina", group: "Document", icon: "page", run: () => s.setView("page") },
        { id: "export", label: "Exporta a PDF, Word, HTML o Markdown", group: "Document", hint: "⌘P", icon: "download", run: () => useStore.setState({ exportOpen: true }) },
        { id: "insp-format", label: "Panell: Format", group: "Document", icon: "type", run: () => s.setInspector("format") },
        { id: "ai-review", label: "IA: revisa l'ortografia i la gramàtica", group: "IA", icon: "sparkle", run: () => useStore.setState({ inspector: "ai", aiMode: "review" }) },
        { id: "ai-write", label: "IA: ajuda'm a redactar (millora, reescriu, resumeix…)", group: "IA", icon: "sparkle", run: () => useStore.setState({ inspector: "ai", aiMode: "write" }) },
        { id: "ai-design", label: "IA: proposa un disseny per al document", group: "IA", icon: "sparkle", run: () => useStore.setState({ inspector: "ai", aiMode: "design" }) },
        { id: "insp-links", label: "Panell: Connexions (qui enllaça aquest document)", group: "Document", icon: "graph", run: () => s.setInspector("links") },
        { id: "insp-props", label: "Panell: Propietats del document", group: "Document", icon: "props", run: () => s.setInspector("props") },
        { id: "insp-comments", label: "Panell: Comentaris", group: "Document", icon: "comment", run: () => s.setInspector("comments") },
        { id: "insp-versions", label: "Panell: Versions (historial)", group: "Document", icon: "history", run: () => s.setInspector("versions") },
        {
          id: "insp-page",
          label: "Panell: Pàgina i estils",
          group: "Document",
          icon: "page",
          run: () => {
            s.setInspector("page");
            s.setView("page");
          },
        },
        { id: "color", label: "Color del text i ressaltat…", group: "Text", icon: "type", run: () => s.setInspector("format") },
        ...([[0.8, "petita"], [1.25, "gran"], [1.6, "molt gran"], [2.2, "enorme"]] as const).map(([v, l]) => ({ id: `fs-${v}`, label: `Mida del text: ${l}`, group: "Text", icon: "type", run: () => ch().setFontSize(v).run() })),
        { id: "fs-1", label: "Mida del text: normal", group: "Text", icon: "type", run: () => ch().unsetFontSize().run() },
        { id: "uncolor", label: "Treu el color i el ressaltat de la selecció", group: "Text", icon: "x", run: () => ch().unsetTextColor().unsetHighlight().run() },
        { id: "a-left", label: "Alinea a l'esquerra", group: "Text", hint: "⌘⇧L", icon: "alignLeft", run: () => ch().setTextAlign("left").run() },
        { id: "a-center", label: "Centra el text", group: "Text", hint: "⌘⇧E", icon: "alignCenter", run: () => ch().setTextAlign("center").run() },
        { id: "a-right", label: "Alinea a la dreta", group: "Text", hint: "⌘⇧R", icon: "alignRight", run: () => ch().setTextAlign("right").run() },
        { id: "a-just", label: "Justifica el text", group: "Text", hint: "⌘⇧J", icon: "alignJustify", run: () => ch().setTextAlign("justify").run() },
        ...INSERT_ITEMS.filter((it) => it.id !== "p").map((it) => ({ id: `ins-${it.id}`, label: `Insereix: ${it.label}`, group: "Insereix", icon: it.icon, run: () => it.run(ed) })),
        { id: "free", label: "Afegeix una nota lliure en aquest full", group: "Insereix", icon: "freeText", run: () => useStore.getState().freeNoteHere?.() },
      );
    }
    const all = docs(s.tree);
    const recent = s.recentDocs.filter((p) => p !== s.current).map((p) => all.find((d) => d.path === p)).filter((d): d is (typeof all)[number] => !!d);
    const rec: Cmd[] = recent.slice(0, 5).map((d) => ({ id: `rec:${d.path}`, label: d.name, detail: d.folder || "Arrel", group: "Recents", icon: "file", run: () => void s.openDoc(d.path) }));
    for (const d of all) c.push({ id: `doc:${d.path}`, label: d.name, detail: d.folder || "Arrel", group: "Documents", icon: "file", run: () => void s.openDoc(d.path) });
    return [...rec, ...c];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.tree, s.focus, inDoc, ed, s.recentDocs, s.current]);

  const shown = useMemo(() => {
    const f = fold(q.trim(), true, false);
    if (!f) return cmds.filter((c) => c.group !== "Documents");
    const words = f.split(/\s+/);
    return cmds
      .map((c) => {
        const hay = fold(`${c.label} ${c.detail ?? ""}`, true, false);
        if (!words.every((w) => hay.includes(w))) return null;
        const score = (hay.startsWith(words[0]) ? 0 : 1) + (c.group === "Documents" ? 0.5 : 0);
        if (c.group === "Recents") return null;
        return { c, score };
      })
      .filter((x): x is { c: Cmd; score: number } => !!x)
      .sort((a, b) => a.score - b.score)
      .slice(0, 40)
      .map((x) => x.c);
  }, [q, cmds]);

  const sel = Math.min(idx, Math.max(0, shown.length - 1));
  const run = (c: Cmd | undefined) => {
    if (!c) return;
    close();
    c.run();
  };

  let lastGroup = "";
  return (
    <Dialog className="palette" label="Paleta d'ordres" onClose={close}>
        <div className="pal-input">
          <Icon name="search" />
          <input
            autoFocus
            aria-label="Cerca una ordre o un document"
            role="combobox"
            aria-expanded="true"
            value={q}
            placeholder="Què vols fer? Escriu una ordre o el nom d'un document"
            aria-controls="pal-list"
            aria-activedescendant={shown[sel] ? `pal-${sel}` : undefined}
            onChange={(e) => {
              setQ(e.target.value);
              setIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const n = shown.length;
                if (!n) return;
                const next = (sel + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
                setIdx(next);
                list.current?.querySelector(`#pal-${next}`)?.scrollIntoView({ block: "nearest" });
              } else if (e.key === "Enter") {
                e.preventDefault();
                run(shown[sel]);
              }
            }}
          />
          <span className="kbd">Esc</span>
        </div>
        <div className="pal-list" id="pal-list" role="listbox" ref={list}>
          {shown.length === 0 && <div className="empty">Cap ordre ni document coincideix amb «{q}».</div>}
          {shown.map((c, i) => {
            const head = c.group !== lastGroup ? c.group : null;
            lastGroup = c.group;
            return (
              <div key={c.id}>
                {head && <div className="pal-group">{head}</div>}
                <button id={`pal-${i}`} role="option" aria-selected={i === sel} className={`pal-item ${i === sel ? "on" : ""}`} onMouseMove={() => i !== sel && setIdx(i)} onClick={() => run(c)}>
                  <Icon name={c.icon} />
                  <span className="pl">{c.label}</span>
                  {c.detail && <span className="pd">{c.detail}</span>}
                  {c.hint && <span className="kbd">{c.hint}</span>}
                </button>
              </div>
            );
          })}
        </div>
    </Dialog>
  );
}
