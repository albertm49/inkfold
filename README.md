<p align="center">
  <img src="src-tauri/icons/inkfold.svg" width="96" alt="Logo d'Inkfold">
</p>

<h1 align="center">Inkfold</h1>

<p align="center">Un processador de text per escriure a poc a poc, amb els documents com a fitxers Markdown a una carpeta teva.</p>

---

Inkfold és una app d'escriptori (Mac i Windows) per escriure documents i notes. Té dues maneres de veure el mateix text:

- **Flux:** per escriure sense distraccions, sense fulls ni marges.
- **Pàgina:** el document paginat com quedarà en paper, editable directament, amb el mateix motor que fa el PDF.

Tot es desa com a **Markdown normal** en una carpeta del teu ordinador. Pots obrir els fitxers amb Obsidian, VS Code o qualsevol altre editor, i Inkfold no en perd res.

## Què pot fer

**Escriure**
- Editor ric: títols, llistes, cites, codi, taules (`/taula 3 4`), color i ressaltat del text, alineació, enllaços i enllaços entre documents (`[[...]]`).
- Inserir de manera visual: el botó **+** del marge, el menú **/** o la paleta d'ordres **⌘K**.
- Imatges (des d'un fitxer, enganxant-les o arrossegant-les) que es poden fer grans o petites arrossegant la cantonada.
- Signatura visual (dibuixada amb el trackpad o pujada) amb nom, càrrec, lloc i data.
- Notes al peu, citacions bibliogràfiques (APA o numèriques) i bibliografia automàtica.
- Índex automàtic amb els números de pàgina.
- Columnes, salts de pàgina i notes lliures en qualsevol punt del full.
- Comentaris sobre un tros de text.
- Notes ràpides (⌘J) i cerca a la carpeta (⌘⇧F).

**Pàgina i exportació**
- Plantilles (Informe, Carta, Acta de reunió, Treball acadèmic), mida i orientació del full, marges, capçalera i peu amb el número de pàgina, tipografies, interlineat i títols numerats.
- Paginació exacta: els paràgrafs es parteixen per línies, les llistes per elements i les taules per files amb la capçalera repetida.
- Exportació a **PDF**, **Word (.docx)**, **HTML** i **Markdown**. A Word, les notes al peu, l'índex i els comentaris també són de Word.

**Les teves dades**
- Fitxers `.md` com a font de veritat, amb escriptura atòmica (un tall de llum no deixa un fitxer a mitges).
- Paperera recuperable i **historial de versions** de cada document: comparar i restaurar.
- Les imatges es copien a `adjunts/`, al costat del document.

## Format dels fitxers

El que no és Markdown estàndard va en blocs que es llegeixen bé en qualsevol editor:

```markdown
---
title: Informe
page:
  tpl: Informe
references:
  - id: ferrer2020
    type: book
    author: [{ family: Ferrer, given: Laia }]
    issued: { date-parts: [[2020]] }
    title: L'atenció lenta
---

::: toc
:::

# Introducció

Text amb una nota[^1], una cita [@ferrer2020, p. 23] i un {==comentari==}{>>Revisar<<}.

![Gràfic](adjunts/grafic.png "50% · dreta")

:::: {.columns}
::: {.column}
Columna esquerra
:::
::: {.column}
Columna dreta
:::
::::

::: bibliography
:::

[^1]: El text de la nota.
```

Les notes al peu, les cites i les columnes fan servir la sintaxi de **Pandoc**. Els comentaris fan servir **CriticMarkup**.

## Com arrencar-lo

Cal **Node 20+** i **Rust** (`rustup`).

```bash
npm install
npm run tauri dev      # l'app en mode desenvolupament
npm run tauri build    # l'instal·lador (.app/.dmg a Mac, .msi/.exe a Windows)
```

Proves:

```bash
npm test                     # interfície (Vitest)
cd src-tauri && cargo test   # backend (Rust)
```

## Com està fet

- **Interfície:** React + [Tiptap](https://tiptap.dev) (ProseMirror), Zustand i Vite.
- **Escriptori:** [Tauri 2](https://tauri.app), amb el backend en Rust.
- **Estructura:**
  - `src/editor/`: les extensions de l'editor (paginació, notes, cites, índex, columnes, comentaris, imatges…).
  - `src/lib/`: format dels documents, motor de paginació (`page.ts`), impressió, exportació a Word (`docx.ts`), format de les cites (`cite.ts`).
  - `src/components/`: la interfície.
  - `src-tauri/src/`: biblioteca de fitxers (`vault.rs`), imatges i signatures (`assets.rs`), versions (`versions.rs`) i cerca (`search.rs`).
  - `docs/`: arquitectura, decisions i estat del projecte (`docs/ESTAT.md`).

## Estat

En desenvolupament. Les fases i el que queda per fer són a [`docs/ESTAT.md`](docs/ESTAT.md) i a [`docs/fase-0-arquitectura.md`](docs/fase-0-arquitectura.md).
