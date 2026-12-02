// Paleta d'ordres (⌘K): totes les accions de Quire Notes, cercables pel nom.
// Si una funció no té botó a la vista, aquí sempre es pot trobar.
import { openDiaryDay } from "./DiaryPane";
import { isoDay } from "../lib/diary";
import { checkForUpdate } from "../lib/update";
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
      { id: "new", label: t("Document nou"), group: "Accions", hint: "⌘N", icon: "plus", run: () => void s.newDoc() },
      { id: "slides", label: t("Presentació nova (diapositives)"), group: "Accions", icon: "slides", run: () => void s.newSlides() },
      { id: "folder", label: t("Carpeta nova"), group: "Accions", icon: "fplus", run: () => void s.newFolder() },
      { id: "note", label: t("Nota ràpida"), group: "Accions", hint: "⌘J", icon: "note", run: () => useStore.setState({ capture: true }) },
      { id: "search", label: t("Cerca a la carpeta"), group: "Accions", hint: "⌘⇧F", icon: "search", run: () => useStore.setState({ mode: "search", focus: false }) },
      { id: "open", label: t("Obre un document… (Markdown, Word o PowerPoint)"), group: "Accions", hint: "⌘O", icon: "open", run: () => void s.openFromDisk() },
      { id: "docx", label: t("Importa un document de Word (.docx)…"), group: "Accions", icon: "word", run: async () => {
          const f = await api.pickDocx();
          if (f) await s.importDocx({ external: f });
        } },
      { id: "drive", label: t("Google Drive: connecta i sincronitza…"), group: "Accions", icon: "cloud", run: () => useStore.setState({ driveOpen: true }) },
      { id: "today", label: t("Nota d'avui (diari)"), group: "Accions", hint: "⌘⇧D", icon: "calendar", run: () => (useStore.setState({ mode: "diary" }), void openDiaryDay(isoDay(new Date()))) },
      { id: "tags", label: t("Etiquetes de la biblioteca"), group: "Accions", icon: "tag", run: () => useStore.setState({ mode: "tags", tagSel: null }) },
      { id: "fonts", label: t("Tipografies de Google Fonts…"), group: "Accions", icon: "type", run: () => useStore.setState({ fontsOpen: true }) },
      { id: "template", label: t("Document des d'una plantilla…"), group: "Accions", icon: "template", run: () => useStore.setState({ templatesOpen: true }) },
      { id: "drivepick", label: t("Obre des de Google Drive…"), group: "Accions", icon: "cloud", run: () => void useStore.getState().openFromDrive() },
      { id: "lib", label: t("Mostra la biblioteca"), group: "Accions", icon: "files", run: () => s.setMode("docs") },
      { id: "graph", label: t("Graf de la biblioteca"), group: "Accions", hint: "⌘⇧G", icon: "graph", run: () => useStore.setState({ mode: "graph", focus: false }) },
      { id: "update", label: t("Cerca actualitzacions"), group: "Ajuda", icon: "download", run: () => void checkForUpdate(true) },
      { id: "keys", label: t("Dreceres de teclat"), group: "Ajuda", icon: "keyboard", run: () => useStore.setState({ shortcuts: true }) },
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
      { id: "theme", label: t("Canvia entre tema clar i fosc"), group: "Aparença", icon: "moon", run: () => s.toggleTheme() },
      { id: "focus", label: s.focus ? t("Surt del mode enfocament") : t("Mode enfocament"), group: "Aparença", hint: "⌘.", icon: "focus", run: () => useStore.setState({ focus: !s.focus }) },
    ];
    if (s.current && s.currentKind === "slides") {
      const ev = (name: string, detail?: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));
      c.push(
        { id: "s-present", label: t("Presenta des d'aquesta diapositiva"), group: "Presentació", hint: "⌘⏎", icon: "play", run: () => ev("inkfold:present", "here") },
        { id: "s-present0", label: t("Presenta des del principi"), group: "Presentació", hint: "⌘⇧⏎", icon: "play", run: () => ev("inkfold:present", "start") },
        { id: "s-add", label: t("Diapositiva nova"), group: "Presentació", icon: "plus", run: () => ev("inkfold:slide-add") },
        { id: "s-box", label: t("Caixa de text lliure"), group: "Presentació", icon: "textbox", run: () => ev("inkfold:slide-box") },
        { id: "s-img", label: t("Imatge a la diapositiva"), group: "Presentació", icon: "image", run: () => ev("inkfold:slide-image") },
        { id: "s-pptx", label: t("Exporta a PowerPoint (.pptx)"), group: "Presentació", icon: "download", run: () => ev("inkfold:slide-export", "pptx") },
        { id: "s-pdf", label: t("Exporta a PDF"), group: "Presentació", icon: "download", run: () => ev("inkfold:slide-export", "pdf") },
        { id: "s-design", label: t("Panell: Disseny de la presentació"), group: "Presentació", icon: "slides", run: () => s.setInspector("page") },
        { id: "s-ai", label: t("IA: proposa un disseny o escriu diapositives"), group: "IA", icon: "sparkle", run: () => s.setInspector("ai") },
      );
    }
    if (inDoc && ed) {
      const ch = () => ed.chain().focus();
      c.push(
        { id: "flow", label: t("Vista Flux"), group: "Document", icon: "paragraph", run: () => s.setView("flow") },
        { id: "page", label: t("Vista Pàgina"), group: "Document", icon: "page", run: () => s.setView("page") },
        { id: "export", label: t("Exporta a PDF, Word, HTML o Markdown"), group: "Document", hint: "⌘P", icon: "download", run: () => useStore.setState({ exportOpen: true }) },
        { id: "insp-format", label: t("Panell: Format"), group: "Document", icon: "type", run: () => s.setInspector("format") },
        { id: "ai-review", label: t("IA: revisa l'ortografia i la gramàtica"), group: "IA", icon: "sparkle", run: () => useStore.setState({ inspector: "ai", aiMode: "review" }) },
        { id: "ai-write", label: t("IA: ajuda'm a redactar (millora, reescriu, resumeix…)"), group: "IA", icon: "sparkle", run: () => useStore.setState({ inspector: "ai", aiMode: "write" }) },
        { id: "ai-design", label: t("IA: proposa un disseny per al document"), group: "IA", icon: "sparkle", run: () => useStore.setState({ inspector: "ai", aiMode: "design" }) },
        { id: "insp-links", label: t("Panell: Connexions (qui enllaça aquest document)"), group: "Document", icon: "graph", run: () => s.setInspector("links") },
        { id: "insp-props", label: t("Panell: Propietats del document"), group: "Document", icon: "props", run: () => s.setInspector("props") },
        { id: "insp-comments", label: t("Panell: Comentaris"), group: "Document", icon: "comment", run: () => s.setInspector("comments") },
        { id: "insp-versions", label: t("Panell: Versions (historial)"), group: "Document", icon: "history", run: () => s.setInspector("versions") },
        {
          id: "insp-page",
          label: t("Panell: Pàgina i estils"),
          group: "Document",
          icon: "page",
          run: () => {
            s.setInspector("page");
            s.setView("page");
          },
        },
        { id: "color", label: t("Color del text i ressaltat…"), group: "Text", icon: "type", run: () => s.setInspector("format") },
        ...([[0.8, t("Mida del text: petita")], [1.25, t("Mida del text: gran")], [1.6, t("Mida del text: molt gran")], [2.2, t("Mida del text: enorme")]] as const).map(([v, l]) => ({ id: `fs-${v}`, label: l, group: "Text", icon: "type", run: () => ch().setFontSize(v).run() })),
        { id: "fs-1", label: t("Mida del text: normal"), group: "Text", icon: "type", run: () => ch().unsetFontSize().run() },
        { id: "uncolor", label: t("Treu el color i el ressaltat de la selecció"), group: "Text", icon: "x", run: () => ch().unsetTextColor().unsetHighlight().run() },
        { id: "a-left", label: t("Alinea a l'esquerra"), group: "Text", hint: "⌘⇧L", icon: "alignLeft", run: () => ch().setTextAlign("left").run() },
        { id: "a-center", label: t("Centra el text"), group: "Text", hint: "⌘⇧E", icon: "alignCenter", run: () => ch().setTextAlign("center").run() },
        { id: "a-right", label: t("Alinea a la dreta"), group: "Text", hint: "⌘⇧R", icon: "alignRight", run: () => ch().setTextAlign("right").run() },
        { id: "a-just", label: t("Justifica el text"), group: "Text", hint: "⌘⇧J", icon: "alignJustify", run: () => ch().setTextAlign("justify").run() },
        ...INSERT_ITEMS.filter((it) => it.id !== "p").map((it) => ({ id: `ins-${it.id}`, label: t("Insereix: {x}", { x: it.label }), group: "Insereix", icon: it.icon, run: () => it.run(ed) })),
        { id: "free", label: t("Afegeix una nota lliure en aquest full"), group: "Insereix", icon: "freeText", run: () => useStore.getState().freeNoteHere?.() },
      );
    }
    const all = docs(s.tree);
    const recent = s.recentDocs.filter((p) => p !== s.current).map((p) => all.find((d) => d.path === p)).filter((d): d is (typeof all)[number] => !!d);
    const rec: Cmd[] = recent.slice(0, 5).map((d) => ({ id: `rec:${d.path}`, label: d.name, detail: d.folder || t("Arrel"), group: "Recents", icon: "file", run: () => void s.openDoc(d.path) }));
    for (const d of all) c.push({ id: `doc:${d.path}`, label: d.name, detail: d.folder || t("Arrel"), group: "Documents", icon: "file", run: () => void s.openDoc(d.path) });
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
    <Dialog className="palette" label={t("Paleta d'ordres")} onClose={close}>
        <div className="pal-input">
          <Icon name="search" />
          <input
            autoFocus
            aria-label={t("Cerca una ordre o un document")}
            role="combobox"
            aria-expanded="true"
            value={q}
            placeholder={t("Què vols fer? Escriu una ordre o el nom d'un document")}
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
          {shown.length === 0 && <div className="empty">{t("Cap ordre ni document coincideix amb «{q}».", { q })}</div>}
          {shown.map((c, i) => {
            const head = c.group !== lastGroup ? c.group : null;
            lastGroup = c.group;
            return (
              <div key={c.id}>
                {head && <div className="pal-group">{t(head)}</div>}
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
