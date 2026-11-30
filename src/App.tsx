import { Logo } from "./components/Logo";
import { useEffect, useRef, useState } from "react";
import { CommandPalette } from "./components/CommandPalette";
import { Dialog } from "./components/Dialog";
import { Shortcuts } from "./components/Shortcuts";
import { Editor } from "./components/Editor";
import { SlideEditor } from "./components/SlideEditor";
import { Tooltips } from "./components/Tooltips";
import { Icon } from "./components/Icon";
import { Library } from "./components/Library";
import { NotesPane } from "./components/NotesPane";
import { SearchPane } from "./components/SearchPane";
import { GraphPane, GraphView } from "./components/GraphPane";
import { Welcome } from "./components/Welcome";
import { api } from "./lib/api";
import { currentTheme, useStore, type Mode } from "./store";
import { t } from "./i18n";

const THEME_KEY = "inkfold.theme";

function Toast() {
  const toast = useStore((s) => s.toast);
  const [shown, setShown] = useState(toast);
  useEffect(() => {
    setShown(toast);
    if (!toast) return;
    const t = setTimeout(() => setShown(null), toast.error ? 7000 : 4800);
    return () => clearTimeout(t);
  }, [toast]);
  if (!shown) return null;
  return (
    <div className={`toast ${shown.error ? "error" : ""}`} role="status">
      <span>{shown.msg}</span>
      {shown.action && (
        <button
          onClick={() => {
            shown.fn?.();
            setShown(null);
          }}
        >
          {shown.action}
        </button>
      )}
    </div>
  );
}

function Capture() {
  const addNote = useStore((s) => s.addNote);
  const showToast = useStore((s) => s.showToast);
  const [v, setV] = useState("");
  const close = () => useStore.setState({ capture: false });
  return (
    <Dialog className="capture" label={t("Nota ràpida")} onClose={close}>
        <div className="lbl">
          <span>{t("Nota ràpida")}</span>
          <span>{t("Enter desa · Esc tanca")}</span>
        </div>
        <textarea
          autoFocus
          rows={2}
          value={v}
          placeholder={t("Què tens al cap?")}
          onChange={(e) => setV(e.target.value)}
          onKeyDown={async (e) => {
            if (e.key === "Escape") close();
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (await addNote(v)) {
                close();
                showToast(t("Desada a Notes ràpides"), t("Mostra"), () => useStore.setState({ mode: "notes" }));
              }
            }
          }}
        />
    </Dialog>
  );
}

export default function App() {
  const s = useStore();
  const [booting, setBooting] = useState(true);
  const booted = useRef(false);
  const [narrow, setNarrow] = useState(() => window.matchMedia("(max-width: 1280px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1280px)");
    const h = () => setNarrow(mq.matches);
    mq.addEventListener("change", h);
    return () => mq.removeEventListener("change", h);
  }, []);

  // En entrar al mode enfocament, un avís curt de com sortir-ne.
  const focusOn = s.focus;
  const firstFocus = useRef(true);
  useEffect(() => {
    if (firstFocus.current) {
      firstFocus.current = false;
      return;
    }
    if (focusOn) useStore.getState().showToast(t("Mode enfocament · Esc o ⌘. per sortir"));
  }, [focusOn]);

  // Obre automàticament l'última biblioteca.
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    void api
      .lastVault()
      .then((p) => (p ? s.openVault(p) : undefined))
      .catch(() => {})
      .finally(() => setBooting(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      const t = localStorage.getItem(THEME_KEY);
      if (t) document.documentElement.dataset.theme = t;
      useStore.setState({ theme: currentTheme() });
    } catch {
      /* sense emmagatzematge: tema del sistema */
    }
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const st = useStore.getState();
      if (!st.vault) return;
      const k = e.key.toLowerCase();
      if (mod && k === "k") {
        e.preventDefault();
        useStore.setState({ palette: !st.palette });
      } else if (mod && e.altKey && (k === "i" || e.code === "KeyI")) {
        e.preventDefault();
        st.setInspector(st.inspector ? null : "format");
      } else if (mod && k === "j") {
        e.preventDefault();
        useStore.setState({ capture: true });
      } else if (mod && e.shiftKey && k === "g") {
        e.preventDefault();
        useStore.setState({ mode: st.mode === "graph" ? "docs" : "graph", focus: false });
      } else if (mod && e.shiftKey && k === "f") {
        e.preventDefault();
        useStore.setState({ mode: "search", focus: false });
      } else if (mod && k === "o" && !e.shiftKey) {
        e.preventDefault();
        void st.openFromDisk();
      } else if (mod && k === "n" && !e.shiftKey) {
        e.preventDefault();
        void st.newDoc();
      } else if (mod && k === ".") {
        e.preventDefault();
        useStore.setState({ focus: !st.focus });
      } else if (mod && k === "s") {
        e.preventDefault();
        void st.flush().then(() => st.showToast(t("Desat")));
      } else if (k === "escape" && st.focus && !st.capture) {
        useStore.setState({ focus: false });
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const toggleTheme = s.toggleTheme;
  // Per sota de 1.280 px amb el panell obert, la llista lateral és plegada: el rail no ha de marcar cap espai.
  const sideHidden = !!s.inspector && narrow;

  if (booting) return <div className="welcome" />;
  if (!s.vault)
    return (
      <>
        <Welcome />
        <Toast />
      </>
    );

  const rail: [Mode, string, string][] = [
    ["docs", "files", t("Biblioteca")],
    ["notes", "note", t("Notes ràpides (⌘J)")],
    ["search", "search", t("Cerca a la carpeta (⌘⇧F)")],
    ["graph", "graph", t("Graf de la biblioteca (⌘⇧G)")],
  ];

  return (
    <div className={`app ${s.focus ? "focus" : ""} ${s.mode === "graph" ? "graph-mode" : ""}`}>
      <header className="app-head">
      <a
        href="#text"
        className="skip"
        onClick={(e) => {
          e.preventDefault();
          const st = useStore.getState();
          if (st.editor) st.editor.commands.focus();
          else document.querySelector<HTMLElement>(".sthumb-list")?.focus();
        }}
      >
        {t("Salta al text")}
      </a>
      <h1 className="sr-only">Inkfold</h1>
      </header>
      <nav className="rail" aria-label={t("Seccions")}>
        <Logo />
        {rail.map(([m, ic, t]) => (
          <button
            key={m}
            className={`rbtn ${s.mode === m && !sideHidden ? "on" : ""}`}
            title={t}
            aria-label={t}
            aria-pressed={s.mode === m && !sideHidden}
            onClick={() => {
              s.setMode(m);
              // En finestres estretes la llista lateral i l'inspector no hi caben alhora: es dona prioritat a la llista.
              if (s.inspector && window.matchMedia("(max-width: 1280px)").matches) s.setInspector(null);
            }}
          >
            <Icon name={ic} />
          </button>
        ))}
        <div className="grow" />
        <button className="rbtn" title={t("Totes les ordres (⌘K)")} aria-label={t("Totes les ordres")} onClick={() => useStore.setState({ palette: true })}>
          <Icon name="command" />
        </button>
        <button className="rbtn" title={s.theme === "dark" ? t("Passa al tema clar") : t("Passa al tema fosc")} aria-label={s.theme === "dark" ? t("Passa al tema clar") : t("Passa al tema fosc")} onClick={toggleTheme}>
          <Icon name={s.theme === "dark" ? "sun" : "moon"} />
        </button>
      </nav>
      <aside className="side">
        {s.mode === "docs" && <Library />}
        {s.mode === "notes" && <NotesPane />}
        {s.mode === "search" && <SearchPane />}
        {s.mode === "graph" && <GraphPane />}
        <div className="side-foot">
          <span className="vname" title={s.vault.path}>
            {s.vault.name}
          </span>
          <button className="hbtn" title={t("Canvia de biblioteca")} aria-label={t("Canvia de biblioteca")} onClick={() => void s.closeVault()}>
            <Icon name="swap" />
          </button>
        </div>
      </aside>
      {s.current && s.currentKind === "slides" ? <SlideEditor key="slides" /> : <Editor />}
      {s.mode === "graph" && <GraphView />}
      {s.capture && <Capture />}
      {s.palette && <CommandPalette />}
      {s.shortcuts && <Shortcuts />}
      <Toast />
      <Tooltips />
    </div>
  );
}
