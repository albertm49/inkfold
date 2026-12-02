import { useEffect, useRef, useState, type DragEvent } from "react";
import type { TreeNode } from "../lib/api";
import { folderOf } from "../lib/doc";
import { folderColor, useStore } from "../store";
import { Icon } from "./Icon";
import { t } from "../i18n";

const DRAG = "application/x-inkfold-path";

function countDocs(n: TreeNode): number {
  return n.children.reduce((a, c) => a + (c.kind === "doc" ? 1 : countDocs(c)), 0);
}

function Rename({ initial, onDone }: { initial: string; onDone: (v: string | null) => void }) {
  const [v, setV] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (ok: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(ok ? v : null);
  };
  return (
    <input
      ref={ref}
      className="rename"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(true);
        if (e.key === "Escape") finish(false);
      }}
      onBlur={() => finish(true)}
    />
  );
}

function Row({ node, depth }: { node: TreeNode; depth: number }) {
  const s = useStore();
  const [drop, setDrop] = useState(false);
  const isFolder = node.kind === "folder";
  const isWord = node.kind === "docx";
  const isPpt = node.kind === "pptx";
  const isPdf = node.kind === "pdf";
  const office = isWord || isPpt || isPdf;
  // Les presentacions de Quire Notes (`kind: slides`) surten amb una icona pròpia.
  const isDeck = !isFolder && !office && s.links?.docs.find((d) => d.path === node.path)?.props.kind === "slides";
  const open = !s.collapsed.has(node.path);
  const renaming = s.renaming === node.path;

  const onDragStart = (e: DragEvent) => {
    e.dataTransfer.setData(DRAG, node.path);
    e.dataTransfer.effectAllowed = "move";
  };
  const accepts = (e: DragEvent) => isFolder && e.dataTransfer.types.includes(DRAG);
  const onDrop = (e: DragEvent) => {
    setDrop(false);
    const p = e.dataTransfer.getData(DRAG);
    if (!p || p === node.path || node.path.startsWith(p + "/")) return;
    e.preventDefault();
    e.stopPropagation();
    void s.move(p, node.path);
  };
  const finishRename = async (v: string | null) => {
    useStore.setState({ renaming: null });
    if (v != null) await s.rename(node.path, v, !isFolder);
  };

  return (
    <div>
      <div
        className={`row ${isFolder ? "folder" : "doc"} ${!isFolder && (s.pdf ? s.pdf === node.path : s.current === node.path) ? "active" : ""} ${isFolder && s.selFolder === node.path ? "sel" : ""} ${drop ? "drop" : ""}`}
        style={{ ["--d" as string]: depth }}
        role="treeitem"
        aria-level={depth + 1}
        aria-expanded={isFolder ? open : undefined}
        aria-selected={isFolder ? s.selFolder === node.path : s.current === node.path}
        data-path={node.path}
        // Un sol element de la llista entra a l'ordre del tabulador (vegeu `onTreeKey`).
        tabIndex={-1}
        draggable={!renaming}
        onDragStart={onDragStart}
        onDragOver={(e) => {
          if (accepts(e)) {
            e.preventDefault();
            setDrop(true);
          }
        }}
        onDragLeave={() => setDrop(false)}
        onDrop={onDrop}
        onClick={() => (isFolder ? s.toggleFolder(node.path) : isWord ? void s.importDocx({ path: node.path }) : isPpt ? void s.importPptx({ path: node.path }) : isPdf ? s.openPdf(node.path) : void s.openDoc(node.path).then(() => s.setMode("docs")))}
        title={isWord ? t("Document de Word: fes-hi clic per obrir-lo a Quire Notes (se'n fa una còpia .md al costat; l'original no es toca)") : isPpt ? t("Presentació de PowerPoint: fes-hi clic per obrir-la a Quire Notes (se'n fa una còpia .md al costat; l'original no es toca)") : undefined}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (!office) useStore.setState({ renaming: node.path });
        }}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter") (e.currentTarget as HTMLElement).click();
          else if (e.key === "ArrowRight" && isFolder && !open) (e.preventDefault(), e.stopPropagation(), s.toggleFolder(node.path));
          else if (e.key === "ArrowLeft" && isFolder && open) (e.preventDefault(), e.stopPropagation(), s.toggleFolder(node.path));
          if (e.key === "F2" && !office) useStore.setState({ renaming: node.path });
          if ((e.key === "Backspace" || e.key === "Delete") && (e.metaKey || e.ctrlKey)) void s.trash(node.path, !isFolder);
        }}
      >
        {isFolder ? (
          <>
            <span className={`chev ${open ? "open" : ""}`}>
              <Icon name="chev" />
            </span>
            {node.path === "Google Drive" ? <Icon name="cloud" className="fi fi-drive" /> : <span className="dot" style={{ background: `var(${folderColor(node.path)})` }} />}
          </>
        ) : (
          <>
            <span style={{ width: 14 }} />
            <Icon name={isWord ? "word" : isPpt || isDeck ? "slides" : isPdf ? "pdf" : "file"} className={`fi ${isWord ? "fi-word" : ""} ${isPpt ? "fi-ppt" : ""} ${isPdf ? "fi-pdf" : ""}`} />
          </>
        )}
        {renaming ? <Rename initial={node.name} onDone={finishRename} /> : <span className="name">{node.name}</span>}
        {isWord && !renaming && <span className="word-badge">Word</span>}
        {isPpt && !renaming && <span className="word-badge ppt-badge">PowerPoint</span>}
        {isPdf && !renaming && <span className="word-badge pdf-badge">PDF</span>}
        {isFolder && !renaming && <span className="count">{countDocs(node)}</span>}
        {!renaming && (
          <span className="row-acts">
            {isFolder && (
              <>
                <button className="row-act" tabIndex={-1} title={t("Document nou aquí")} aria-label={t("Document nou aquí")} onClick={(e) => (e.stopPropagation(), void s.newDoc(node.path))}>
                  <Icon name="plus" />
                </button>
                <button className="row-act" tabIndex={-1} title={t("Presentació nova aquí")} aria-label={t("Presentació nova aquí")} onClick={(e) => (e.stopPropagation(), void s.newSlides(node.path))}>
                  <Icon name="slides" />
                </button>
                <button
                  className="row-act" tabIndex={-1}
                  title={t("Cerca en aquesta carpeta")} aria-label={t("Cerca en aquesta carpeta")}
                  onClick={(e) => {
                    e.stopPropagation();
                    s.setSearch({ folder: node.path });
                    s.setMode("search");
                  }}
                >
                  <Icon name="search" />
                </button>
              </>
            )}
            <button className="row-act danger" tabIndex={-1} title={t("Envia a la paperera (⌘⌫)")} aria-label={t("Envia a la paperera (⌘⌫)")} onClick={(e) => (e.stopPropagation(), void s.trash(node.path, !isFolder))}>
              <Icon name="trash" />
            </button>
          </span>
        )}
      </div>
      {isFolder && open && (
        <div role="group">
          {node.children.length ? (
            node.children.map((c) => <Row key={c.path} node={c} depth={depth + 1} />)
          ) : (
            <div className="empty-row" style={{ ["--d" as string]: depth }}>
              {t("Buida. Arrossega-hi documents.")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Un sol botó «Nou» amb un menú: document, presentació, carpeta i obrir un fitxer de fora. */
function NewMenu() {
  const s = useStore();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  }, [open]);
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) btn.current?.focus();
  };
  const items: [string, string, string | null, () => void][] = [
    ["plus", t("Document nou"), "⌘N", () => void s.newDoc()],
    ["template", t("Des d'una plantilla…"), null, () => useStore.setState({ templatesOpen: true })],
    ["slides", t("Presentació nova"), null, () => void s.newSlides()],
    ["fplus", t("Carpeta nova"), null, () => void s.newFolder(s.selFolder || "")],
    ["open", t("Obre un document…"), "⌘O", () => void s.openFromDisk()],
    ["cloud", t("Obre des de Google Drive…"), null, () => void s.openFromDrive()],
    ["cloud", t("Google Drive…"), null, () => useStore.setState({ driveOpen: true })],
  ];
  return (
    <div className="more-wrap">
      <button ref={btn} className={`newbtn ${open ? "on" : ""}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="plus" />
        {t("Nou")}
      </button>
      {open && (
        <>
          <div className="menu-catch" onClick={() => close(false)} />
          <div
            className="dropmenu newmenu"
            role="menu"
            aria-label={t("Nou")}
            ref={menu}
            onKeyDown={(e) => {
              const all = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]")];
              const i = all.indexOf(document.activeElement as HTMLElement);
              const go = (j: number) => (e.preventDefault(), all[(j + all.length) % all.length]?.focus());
              if (e.key === "ArrowDown") go(i + 1);
              else if (e.key === "ArrowUp") go(i - 1);
              else if (e.key === "Home") go(0);
              else if (e.key === "End") go(all.length - 1);
              else if (e.key === "Escape") (e.preventDefault(), close());
              else if (e.key === "Tab") close(false);
            }}
          >
            {items.map(([ic, label, kbd, run], k) => (
              <button
                key={label}
                role="menuitem"
                tabIndex={-1}
                className={k === 4 ? "sep-before" : ""}
                onClick={() => {
                  close(false);
                  run();
                }}
              >
                <Icon name={ic} />
                {label}
                {kbd && <span className="kbd">{kbd}</span>}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function Library() {
  const s = useStore();
  const [rootDrop, setRootDrop] = useState(false);
  // Arbre amb el teclat (com el Finder): un sol element de la llista és al tabulador, i les fletxes hi naveguen.
  const treeRef = useRef<HTMLDivElement>(null);
  const roving = useRef<string | null>(null);
  const rows = () => [...(treeRef.current?.querySelectorAll<HTMLElement>("[role=treeitem]") ?? [])];
  useEffect(() => {
    const all = rows();
    if (!all.length) return;
    const want = all.find((r) => r.dataset.path === roving.current) ?? all.find((r) => r.dataset.path === s.current) ?? all.find((r) => r.dataset.path === s.selFolder) ?? all[0];
    for (const r of all) r.tabIndex = r === want ? 0 : -1;
  });
  const onTreeFocus = (e: React.FocusEvent) => {
    const r = (e.target as HTMLElement).closest<HTMLElement>("[role=treeitem]");
    if (!r) return;
    roving.current = r.dataset.path ?? null;
    for (const x of rows()) x.tabIndex = x === r ? 0 : -1;
  };
  const onTreeKey = (e: React.KeyboardEvent) => {
    const cur = (e.target as HTMLElement).closest<HTMLElement>("[role=treeitem]");
    if (!cur || e.target !== cur) return;
    const all = rows();
    const i = all.indexOf(cur);
    let to: HTMLElement | undefined;
    if (e.key === "ArrowDown") to = all[i + 1];
    else if (e.key === "ArrowUp") to = all[i - 1];
    else if (e.key === "Home") to = all[0];
    else if (e.key === "End") to = all[all.length - 1];
    else if (e.key === "ArrowRight" && cur.getAttribute("aria-expanded") === "true") to = all[i + 1];
    else if (e.key === "ArrowLeft" && cur.getAttribute("aria-expanded") !== "true") {
      // A la carpeta que el conté.
      const group = cur.parentElement?.closest("[role=group]");
      to = (group?.previousElementSibling as HTMLElement | null) ?? undefined;
    } else return;
    e.preventDefault();
    to?.focus();
  };
  return (
    <section className="pane">
      <div className="pane-head">
        <h2>{t("Biblioteca")}</h2>
        <NewMenu />
      </div>
      <div
        className={`pane-body ${rootDrop ? "drop" : ""}`}
        role="tree"
        aria-label={t("Documents de la biblioteca")}
        ref={treeRef}
        onKeyDown={onTreeKey}
        onFocus={onTreeFocus}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes(DRAG)) {
            e.preventDefault();
            setRootDrop(true);
          }
        }}
        onDragLeave={() => setRootDrop(false)}
        onDrop={(e) => {
          setRootDrop(false);
          const p = e.dataTransfer.getData(DRAG);
          if (p && folderOf(p) !== "") void s.move(p, "");
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) useStore.setState({ selFolder: "" });
        }}
      >
        {s.tree.length ? (
          s.tree.map((n) => <Row key={n.path} node={n} depth={0} />)
        ) : (
          <div className="empty">
            <b>{t("La biblioteca és buida")}</b>
            {t("Crea el primer document amb el botó + de dalt.")}
          </div>
        )}
        <div className="root-drop" title={t("Deixa-hi un document per moure'l a l'arrel")} />
      </div>
    </section>
  );
}
