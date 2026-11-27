# Quire · Fase 0: arquitectura, stack i sistema visual

> Nom de treball: **Quire** (triat el 26/11/2026). Estat: proposta pendent d'aprovació.

## 1. Tipus d'aplicació

**App d'escriptori amb Tauri 2 + React + TypeScript (Vite).**

| Decisió | Per què | Alternatives descartades |
|---|---|---|
| Tauri 2 | Binari de ~10 MB, poca RAM, accés natiu al sistema de fitxers i backend en Rust (ideal per a cerca i indexació ràpides). Funciona a macOS, Windows i Linux. | **Electron**: més pes (150 MB+) i més memòria. **Web pura**: no dona control real sobre fitxers locals. |
| React + TypeScript | Ecosistema més gran per a editors (TipTap) i graf (Sigma.js); tipus estrictes per a un model de dades que creixerà. | Svelte/Vue: vàlids, però menys extensions d'editor madures. |
| Zustand | Estat global petit i explícit (document obert, panells, cerca). | Redux: massa cerimònia per a aquest abast. |

## 2. Emmagatzematge local (les dades són teves)

**Una "biblioteca" = una carpeta normal del disc amb fitxers Markdown.** Compatible amb Obsidian, amb git i amb qualsevol editor de text.

```
La meva biblioteca/
├── Assaigs/
│   └── Elogi de la lentitud.md
├── Feina/
│   └── Reunions/
│       └── Reunió 14 de novembre.md
├── Notes ràpides/
│   └── 2026-11-26 0912.md        ← cada nota ràpida és un fitxer petit
└── .quire/                        ← dades de l'app (es poden esborrar i regenerar)
    ├── config.json                ← preferències, carpetes obertes, tema
    ├── index.sqlite               ← índex de cerca, enllaços i backlinks
    └── revisions/                 ← historial de propostes d'IA acceptades/rebutjades
```

Cada document porta metadades en *frontmatter* YAML (estil Notion, però en text pla):

```markdown
---
id: 01JD7K3M9X…          # ULID estable: els enllaços no es trenquen si reanomenes
title: Elogi de la lentitud
status: esborrany
tags: [assaig, atenció]
created: 2026-11-02T09:14
updated: 2026-11-26T10:03
---
## Per què escric a poc a poc
Fa temps que sospito que el temps lent… [[Ritme i atenció]]
```

- **Font de veritat:** sempre els `.md`. L'índex SQLite és una cache: si es corromp, es reconstrueix.
- **Desat fiable:** escriptura atòmica (fitxer temporal + `rename`), desat automàtic amb *debounce* de 600 ms i còpia a `.quire/` abans de sobreescriure.
- **Canvis externs:** el backend vigila la carpeta (crate `notify`) i recarrega si edites el fitxer amb un altre programa.

## 3. Motor de l'editor

**TipTap 2 (sobre ProseMirror).**

- Model de document estructurat per blocs → dona la sensació modular de Notion (menú `/`, blocs, arrossegar blocs) sense perdre l'editor de text "de debò".
- Les *decorations* de ProseMirror permeten subratllar resultats de cerca i suggeriments del corrector **sense tocar el text**, que és clau per al flux de revisió de la Fase 3.
- Conversió Markdown ↔ document amb `remark`/`mdast` i un serialitzador propi per controlar `[[enllaços]]`, *frontmatter* i blocs personalitzats.
- Risc conegut: la fidelitat del Markdown en anada i tornada. Es cobrirà amb tests de *round-trip* a la Fase 1.

## 4. Motor de cerca

Dues capes, perquè la teva prioritat és la **frase exacta dins d'una carpeta**:

1. **Cerca literal en viu (Rust, crates `grep-searcher` + `ignore` de ripgrep).** Recorre només la carpeta triada, troba frases exactes en mil·lisegons fins i tot amb milers de fitxers, i retorna línia, posició i context. Opció d'ignorar accents i majúscules (important en català: *temps lent* = *Temps lènt*).
2. **Índex SQLite FTS5.** Per a títols, etiquetes, rànquing i resultats instantanis mentre escrius.
3. **Fase 3:** cerca "per idea" amb *embeddings* locals guardats a `sqlite-vec`, a la mateixa base de dades.

## 5. Llibreria de graf

**Sigma.js + graphology** (WebGL). Aguanta milers de nodes amb fluïdesa, té *layout* ForceAtlas2 que es pot executar en un Web Worker i filtres per atributs (carpeta, etiqueta). D3 és més flexible però va a SVG/canvas i costa més amb biblioteques grans; Cytoscape és més pesat per a aquest ús.

## 6. Correctors i IA (preparat des d'ara, s'implementa a la Fase 3)

- **Ortografia/gramàtica:** LanguageTool, que té regles de català molt bones mantingudes per Softcatalà. Es pot fer servir en servidor local (privat) o per API. Per al subratllat instantani, diccionaris Hunspell de català amb `nspell`.
- **IA:** API de Claude cridada des del backend Rust (la clau es guarda al clauer del sistema, mai al codi). Les respostes es demanen com a **propostes d'edició estructurades** → es mostren en *diff* (`diff-match-patch`) → només s'apliquen si les acceptes. Res no s'escriu a cegues.
- El context de carpeta per a la IA reaprofita l'índex de cerca (només s'envien els fragments rellevants, no la biblioteca sencera).

## 7. Estructura del projecte

```
quire/
├── docs/                    ← aquest document i decisions futures
├── mockup/                  ← prototips HTML de cada fase
├── src/                     ← frontend React
│   ├── app/                 ← shell, rutes, dreceres globals
│   ├── features/
│   │   ├── library/         ← arbre de carpetes, crear/moure/reanomenar
│   │   ├── editor/          ← TipTap, menú /, barra contextual
│   │   ├── notes/           ← notes ràpides i captura ⌘J
│   │   ├── search/          ← cerca a la carpeta
│   │   ├── links/           ← [[enllaços]], backlinks, graf (Fase 2)
│   │   └── review/          ← corrector i IA (Fase 3)
│   ├── lib/                 ← markdown, frontmatter, utilitats
│   └── styles/tokens.css    ← sistema visual
└── src-tauri/               ← backend Rust
    └── src/
        ├── vault.rs         ← lectura/escriptura atòmica, moviments
        ├── watcher.rs       ← canvis externs
        ├── search.rs        ← cerca literal amb grep-searcher
        └── index.rs         ← SQLite FTS5 + enllaços
```

## 8. Sistema visual

**Direcció:** "taula de treball de paper". Fons de lli càlid, full una mica més clar al centre, tinta marró fosca (no negre pur) i un sol accent verd sàlvia. El groc mel queda reservat per als resultats de cerca, perquè sempre signifiqui "això és el que buscaves".

| Token | Clar | Fosc | Ús |
|---|---|---|---|
| `--desk` | `#E4DCCD` | `#141210` | Fons darrere la finestra |
| `--paper` | `#F2ECE1` | `#1D1A16` | Barres laterals |
| `--sheet` | `#FBF8F2` | `#24201B` | Full d'escriptura |
| `--ink` | `#2C2721` | `#ECE4D6` | Text principal |
| `--ink-2` | `#5E554A` | `#BDB2A1` | Text secundari |
| `--line` | `#E2D9CA` | `#342E27` | Separadors |
| `--accent` | `#47705F` | `#8DBBA6` | Selecció, accions, enllaços |
| `--mark` | `#F3DE9C` | `#6A5520` | Resultats de cerca |

Colors per carpeta (graf i arbre): sàlvia, ocre, argila, pissarra i pruna, tots apagats perquè no competeixin amb el text.

**Tipografia**
- **Literata** per escriure i llegir: dissenyada per a lectura llarga en pantalla, amb bona cursiva i suport complet per a `l·l` i apòstrofs. 19 px, interlineat 1,7, amplada màxima ~68 caràcters.
- **Instrument Sans** per a la interfície: neta i compacta a 13–14 px.
- **JetBrains Mono** per a codi i dreceres.

**Distribució de panells**
`Rail 56 px` · `Barra lateral 280 px (Biblioteca / Notes / Cerca / Graf)` · `Full centrat` · `Panell de context 340 px opcional (Connexions / Revisió)`. Mode enfocament amaga-ho tot excepte el full.

---

## 9. Revisió després del mockup v1 (26/11/2026)

Decisions preses amb l'usuari:

- **Format:** Markdown ampliat. Els estils de pàgina (mida, marges, tipografies, colors, capçalera i peu, plantilla) van al *frontmatter* (`page:`). Els blocs especials són blocs tancats llegibles:
  ```markdown
  ::: chart src="vendes-2026.xlsx" range="Resum!A1:C5" type="bars"
  :::
  ::: table src="clients-2026.xlsx" sheet="Clients"
  :::
  ::: signature id="sig-01" name="Laia Ferrer" date="2026-11-26"
  :::
  ---pagebreak---
  [^1]: Nota al peu en sintaxi Markdown estàndard.   ·   [@idescat2025] per a les cites
  ```
  Els comentaris i les versions van fora del text: `.quire/comments/<id>.json` i `.quire/versions/`.
- **Signatura:** visual ara (dibuixada o imatge, desada a `.quire/signatures/`). La signatura digital amb certificat (PAdES, idCAT o DNIe) va en una fase posterior.
- **Paginació sense "taules fantasma":** el document és un flux de blocs i les pàgines es calculen en mostrar-lo. Les taules es parteixen per files i repeteixen la capçalera. Els títols no es queden sols al final d'una pàgina. Un salt de pàgina al final del document no crea cap pàgina buida. Els salts manuals són un bloc visible que s'esborra amb un clic.
- **PDF = vista de pàgina:** el motor de paginació és el mateix a pantalla i a l'exportació (CSS Paged Media amb Paged.js, impressió a PDF des de la webview). **Word:** `docx` (llibreria JS) a partir del mateix model de blocs. **Excel:** lectura amb SheetJS i vigilància del fitxer per actualitzar taules i gràfics; gràfics amb ECharts.
- **Colors del text i dels títols (panell Pàgina):** mostres predefinides i, a més, un camp per escriure el **codi hexadecimal** (`#47705F` o abreujat `#476`), amb avís si no és vàlid i sense aplicar-lo fins que ho és. Al costat hi ha el selector de color del sistema i un **comptagotes** per agafar un color de la pantalla. Es recorden els **8 últims colors** fets servir, compartits entre documents (a la configuració de l'app). El valor es desa al frontmatter (`page.color`, `page.hcolor`). Referència: `mockup/index.html`, funció `pageSetHTML`.
- **Extres aprovats per al mockup:** plantilles, capçaleres i peus, índex automàtic, notes al peu, bibliografia, exportació a .docx, historial de versions i comentaris.

### Requisits que surten del mockup v2 (apuntats el 26/11/2026)

Coses que el mockup ja ensenya i que s'han de construir, perquè no depenguin de recordar-les:

**Signatura (Fase 2)**
- Es dibuixa amb el ratolí, el trackpad o el dit en un llenç, o es puja com a imatge.
- Nom i càrrec opcionals a sota (p. ex. «Laia Ferrer · Responsable de projectes · Barcelona, 26 de novembre de 2026»).
- Les signatures es desen a `.quire/signatures/` i es poden reutilitzar en altres documents des d'una llista de «Signatures desades».
- Es veuen al document i al PDF/Word. L'avís diu clarament que és una signatura visual, sense validesa legal. La signatura amb certificat (idCAT, DNIe, PAdES) és de la Fase 5.

**Imatges**
- Inserir des d'un fitxer (Fase 2). Barra d'eines en seleccionar-la: alinear a l'esquerra, al centre o a la dreta, substituir i eliminar.
- **Retoc amb IA (Fase 4):** botó «Edita amb IA» a la barra de la imatge. Escrius què vols canviar o tries una drecera: *Elimina el fons*, *Més llum*, *Millora el color i el contrast*, *Fes-la més càlida*, *Blanc i negre*, *Retalla al centre*. La proposta es mostra al costat de l'original i només s'aplica si l'acceptes. L'original es guarda a l'historial de versions.

**Pàgina i estils (Fase 2)**
- Plantilles: *Informe*, *Carta*, *Acta de reunió*, *Treball acadèmic* i *Personalitzada* (qualsevol canvi manual hi passa).
- Mida A4, Carta o A5, vertical o horitzontal. Marges en mm (Estrets 13, Normals 25, Amples 35, o valors propis entre 5 i 60) i una guia dels marges que es pot mostrar.
- Capçalera i peu amb variables `{n}`, `{N}` i `{title}`, i opció de no posar capçalera a la primera pàgina.
- Tipografia i mida del text, interlineat, tipografia dels títols i numeració dels títols (1, 1.1…).
- Colors amb codi hexadecimal, selector, comptagotes i colors recents (vegeu més amunt).
- Barra de zoom (apropa, allunya, ajusta a l'amplada) amb el recompte de pàgines.
- Bloc de dues columnes.

**Exportació (Fase 2)**
- Formats: PDF (idèntic a la vista de pàgina), Word, Markdown i HTML autònom.
- Opcions: capçaleres, peus i números de pàgina; incloure els comentaris al marge; marca d'aigua «Esborrany».

**Text amb IA (Fase 4)**
- «Proposa una millora» sobre el text seleccionat, sempre com a proposta revisable en *diff*, i cerca semàntica a la carpeta.

> Nota: la secció 6 parla de la «Fase 3» per a correctors i IA, però el pla vigent és el de la taula de sota, on la IA és la **Fase 4**.

## 10. Pla de fases actualitzat

| Fase | Contingut |
|---|---|
| 0 | Arquitectura, stack i mockups (v1 i v2) ✓ |
| 1 | Nucli: biblioteca de fitxers, editor ric (vista Flux), notes ràpides, cerca a la carpeta ✓ |
| 2 | ✓ **Pàgina i exportació:** vista de pàgina editable, estils i plantilles, marges, capçaleres i peus, taules robustes, índex, notes, bibliografia, signatura visual (dibuixada i reutilitzable), imatges, colors amb hex i comptagotes, dues columnes, PDF, Word, Markdown i HTML, versions i comentaris |
| 3 | ✓ Xarxa de coneixement: `[[enllaços]]`, backlinks, graf, propietats (27/11/2026; vegeu `docs/ESTAT.md`) |
| 4 | Correctors i IA amb revisió en *diff*, retoc d'imatges amb IA, cerca semàntica |
| 5 | Excel i gràfics enllaçats, signatura digital amb certificat, rendiment i dreceres completes |

## 11. Fase 2 · estat (26/11/2026)

**Fet (part 1: pàgina i exportació bàsica)**
- Selector **Flux / Pàgina** a la barra superior; la vista es recorda.
- **Vista de pàgina editable** sobre el mateix editor: els fulls es dibuixen darrere i uns espais (decoracions, no contingut) empenyen cada bloc al seu full. El Markdown no canvia.
- **Motor de paginació** únic (`src/lib/page.ts`, `layoutBlocks`) per a pantalla, PDF i HTML: els títols no es queden sols al final d'una pàgina, els salts manuals seguits en fan un de sol i un salt al final no crea cap full buit. Mesures amb decimals i espais calculats sobre la posició real, de manera que cada bloc comença just al marge superior amb qualsevol zoom.
- **Salt de pàgina** (`---pagebreak---`): menú `/`, drecera ⌘↵, i botó × a la vista de pàgina amb «Desfés».
- **Panell Pàgina i estils**: plantilles (Informe, Carta, Acta de reunió, Treball acadèmic), mida i orientació, marges, guia dels marges, capçalera i peu amb `{n}` `{N}` `{title}`, sense capçalera a la primera pàgina, tipografia, mida, interlineat, títols numerats. Es desa a `page:` del frontmatter.
- **Colors**: mostres, **codi hexadecimal** amb validació, selector del sistema, **comptagotes** (a macOS, la lupa del sistema, `NSColorSampler`, des de Rust; a Windows encara no n'hi ha i el botó no surt) i 8 colors recents.
- **Zoom**: apropa, allunya, ajusta a l'amplada i recompte de pàgines.
- **Exportació** (⌘P): PDF amb el diàleg d'impressió del sistema, HTML autònom amb les tipografies incrustades i Markdown. Opcions: capçaleres i peus, marca d'aigua «Esborrany».

**Pendent de la Fase 2, en aquest ordre**
1. ~~Partir paràgrafs i llistes llargues entre pàgines~~ **Fet:** els paràgrafs es parteixen per línies (mínim 2 a cada full) i les llistes, entre elements, amb la numeració continuada. Pantalla i PDF fan servir els mateixos talls. Els títols, les cites i el codi passen sencers.
2. ~~Taules~~ **Fet:** inserir amb `/taula`; files i columnes des de la pestanya Format; Markdown estàndard (GFM) amb l'alineació de les columnes. Es parteixen per files, mai deixen la capçalera sola, i la capçalera es repeteix a cada full, a pantalla i al PDF.
3. Imatges (inserir, alinear, substituir) i signatura visual (dibuixada, desada a `.quire/signatures/`, reutilitzable).
4. ~~Notes al peu, índex automàtic amb números de pàgina, citacions i bibliografia~~ **fets** (seccions 16 a 18).
5. Dues columnes.
6. ~~Exportació a Word (.docx)~~ **feta** (27/11/2026, vegeu `docs/ESTAT.md`).
7. Historial de versions i comentaris.

**Per comprovar a l'app d'escriptori:** el PDF s'ha provat amb Chromium. Encara no s'ha provat amb el WebKit de macOS (el motor de Tauri), que pot ignorar la mida de paper del CSS. Si passa, cal triar la mida al diàleg d'impressió.

## 12. Idees noves recollides (26/11/2026)

- **Alineació del text:** esquerra, centre, dreta i justificat, per paràgraf i per títol.
- **Escriptura lliure sobre el full:** el document continua sent un flux que es pagina, com un Word, però també pots escriure on vulguis del full.
- **Diapositives:** un tipus de document per fer presentacions que es puguin obrir i editar com un PowerPoint, amb dissenys suggerits per la IA.
- **Mode «Escolta»:** l'app escolta el micròfon o el so de l'ordinador (un curs, una reunió, un vídeo) i, mentre sona, va escrivint idees i punts importants en una nota. S'ha de decidir si la transcripció es fa al mateix ordinador (privat) o amb un servei extern. A macOS, captar el so del sistema demana permís de gravació de pantalla (ScreenCaptureKit, macOS 13 o posterior); a Windows es fa amb captura en bucle (WASAPI).
- **Organització de la interfície:** com que hi haurà moltes eines, cal una estructura on cada funció tingui el seu lloc sense omplir les barres. La proposta és a la secció 13.

## 13. Organització de la interfície (aprovada el 26/11/2026)

Cada tipus de cosa té **un sol lloc**, i així una funció nova no omple les barres:

| Lloc | Què hi va | Regla |
|---|---|---|
| Rail esquerre | Espais: Biblioteca, Notes, Cerca (més endavant Graf i Presentacions) i, a baix, Totes les ordres i el tema | Màxim 6 espais |
| Barra lateral | Només llistes del rail actiu | Mai eines |
| Barra superior | On ets, estat de desat, Flux/Pàgina, Exporta, Inspector, menú ⋯ | No creix |
| Inspector dret (⌘⌥I) | Pestanyes: **Format**, **Pàgina** (més endavant Connexions, Revisió, Versions, Comentaris) | Funció nova = pestanya nova |
| Al text | Barra flotant en seleccionar (format, alineació, enllaç) i menú `/` | |
| Paleta (⌘K) | Totes les ordres i tots els documents, cercables | Tot s'hi ha de poder trobar |
| Càpsula flotant | «Escolta» mentre grava (previst) | |

**Fet:** inspector amb pestanyes Format i Pàgina; menú ⋯ (paraules i minuts, mode enfocament, tema, ordres); paleta d'ordres ⌘K; **alineació** (esquerra, centre, dreta, justificat; ⌘⇧L/E/R/J; es desa com a `::: align=…`); **capa lliure**: doble clic a un espai buit del full a la vista Pàgina, nota ancorada al full (`::: free page= x= y= w= id=`), que es pot moure entre fulls, eixamplar i esborrar, sempre dins del full, i que surt igual al PDF i a l'HTML. A Flux es veu com una fitxa.

**Pendent:** que el text envolti una nota lliure (opcional); color i mida propis per a cada nota; les diapositives faran servir aquest mateix motor de capa lliure.

**Inserir de manera visual (26/11/2026):** botó **«+»** al marge esquerre de la línia actual (més visible en una línia buida) amb un menú d'icones (Text, Títols, Llistes, Cita, Codi, Separador, Salt de pàgina) i una **graella per triar la mida de la taula** passant-hi el ratolí. Al menú `/`, **`/taula 3 4`** (o `3x4`, `3×4`) crea una taula de 3 columnes i 4 files; amb un sol número, 3 files. Les mateixes insercions surten a la paleta ⌘K. La llista és única (`src/components/InsertMenu.tsx`): els blocs nous (imatge, signatura…) hi entraran i sortiran als tres llocs alhora.

## 14. Revisió d'UI/UX (26/11/2026)

Primera revisió amb l'skill de disseny (dues avaluacions independents: revisió de disseny i detector automàtic): **26/40**. Informe a `.impeccable/critique/`. Correccions fetes:

- **Espai per escriure:** el mode enfocament amaga també el panell, el zoom i el «+», i la barra de dalt només apareix en passar-hi el ratolí. Per sota de 1.280 px amb el panell obert, la llista lateral es plega; si toques un espai del rail, el panell es tanca i torna la llista.
- **Accessibilitat:** diàleg compartit (`Dialog.tsx`) amb `aria-modal`, focus retingut a dins, Esc des de qualsevol lloc i retorn del focus. El fan servir l'exportació, la paleta, la nota ràpida i les dreceres. Noms accessibles al títol, a la barra flotant (amb `role="toolbar"`), al rail i a l'estat de desat (`aria-live`). Gris secundari del tema fosc a #A09582 (arriba al mínim de 4,5:1 a tots els fons).
- **Exportació:** en obrir el diàleg es passa a la vista Pàgina i en tancar-lo es torna a la d'abans. Recompte de pàgines sempre correcte, miniatures dels tres primers fulls (mateix motor que el PDF) i confirmació en acabar.
- **Format coherent:** la barra flotant fa servir icones (títol, subtítol, llista, llista numerada, cita). **Alineació per columna a les taules**, desada al Markdown (`--:`). Dins d'una taula no es mostra «Tipus de bloc».
- **Pestanya Pàgina:** plantilla destacada amb un resum en paraules; etiquetes «Capçalera» i «Peu de pàgina»; botons «+ Número de pàgina / Total de pàgines / Títol» que escriuen `{pàgina}`, `{total}` i `{títol}` (els antics `{n}`, `{N}` i `{title}` continuen funcionant); color avançat plegat a «Color personalitzat…».
- **Títols:** corregit l'error d'estils que els treia l'espai de dalt; escala de mides més clara.
- **Altres:** taules visibles a Flux (línies de columna), «+» més visible, graella de taula amb més contrast, zoom translúcid fins que hi passes el ratolí, **dreceres de teclat** (menú ⋯ i ⌘K), sol i lluna segons el tema, recents primer a ⌘K, ordre per crear una nota lliure sense ratolí, «Desfés» en esborrar una nota lliure, «Torna-ho a provar» si falla el desat, i «Panell» en lloc d'«Inspector».

### Segona revisió (30/40) i correccions

Segona revisió amb la mateixa skill (`impeccable`): **30/40**. Correccions fetes el 26/11/2026:

- **Barra de zoom:** ara és una franja d'estat sota el full (`.pcol` > `.pview` + `.zoombar`), amb opacitat 1. Ja no tapa el text a 1.100 px.
- **Focus:** en tancar qualsevol diàleg, si qui l'havia obert ja no existeix, el focus torna al text (`Dialog.tsx`). En tancar l'exportació, torna sempre al text. Les caselles tenen l'anell normal (abans, un halo de 1,08:1). El títol mostra una línia d'accent quan té el focus.
- **Noms accessibles:** l'editor («Text del document»), el camp de la paleta i tots els botons que només tenien `title`.
- **Teclat:** el menú ⋯ s'obre amb el focus a dins, es recorre amb les fletxes i Inici/Fi, i es tanca amb Esc tornant al botó. La graella de taula del «+» és una sola parada: les fletxes canvien la mida i Enter la insereix. El panell del «+» és `role="dialog"`.
- **Format en un sol vocabulari:** la barra flotant i la pestanya Format agafen els noms i les icones de `INSERT_ITEMS` (`itemById`, `activeBlock`). La barra flotant té H1. La pestanya Format és contextual: «Aquest bloc» o «Aquesta taula», «El text seleccionat» (interruptors independents, no un control segmentat) i «Notes lliures».
- **Taules:** quan el cursor és dins d'una taula surt una barra d'accions a sobre de la taula (files, columnes, eliminar), sense obrir el panell.
- **Descobrir funcions:** text fantasma a la línia buida on tens el cursor, avís únic de doble clic el primer cop a la vista Pàgina (`quire.hint.free`), avís «Esc o ⌘. per sortir» en entrar al mode enfocament, i la fila d'Estat i Etiquetes s'amaga en aquest mode.
- **Menors:** l'avís del diàleg d'impressió surt una sola vegada; el rail no marca cap espai quan la llista lateral és plegada; Flux té una icona pròpia a ⌘K; la plantilla es tria amb targetes que mostren una miniatura del full; `text-wrap: pretty` als paràgrafs de Flux (a Pàgina no, perquè el tall de línies ha de ser idèntic al del PDF); tecles de la pàgina de dreceres a 12 px.

### Tercera revisió (skill `ui-ux-pro-max`, 26/11/2026)

Revisió amb la llista de comprovació de l'skill (accessibilitat, interacció, maquetació, tipografia i color, animació, formularis i navegació), adaptada a escriptori: la mida mínima d'objectiu és la de 24 px de WCAG 2.5.8, no la de 44 px de mòbil. Mesures automàtiques al banc de proves, en tema clar i fosc, a Flux, Pàgina amb el panell, la paleta i la barra flotant.

Trobat i corregit:
- La barra «/» de la ruta (2,5:1) i el «+» del marge (2,3:1) no arribaven al mínim. Ara la barra fa servir `--ink-3` i el «+» té opacitat 0,8.
- Objectius de menys de 24 px: el «+» d'etiquetes (20 px), les accions de les files de la biblioteca (22 px) i la píndola d'Estat (23 px). Ara fan 24 px.
- Calien 23 tabulacions per arribar al text. Ara hi ha un enllaç «Salta al text», el primer element en tabular.
- Els diàlegs i menús apareixien de cop. Ara entren amb un fos de 160 ms (es desactiva amb «reduir moviment»).

Correcte: contrast del text i de les icones a tot arreu, en tots dos temes; «reduir moviment» respectat; avisos que es tanquen sols i que s'anuncien (`role="status"`); «Desfés» en esborrar documents, carpetes i notes; cap emoji fent d'icona; un sol joc d'icones amb el mateix gruix.

Pendent (menor):
- Hi ha 27 regles amb text d'11 o 11,5 px (etiquetes en majúscules i comptadors). Són llegibles, però l'skill recomana un mínim de 12 px.
- Cada fila de carpeta posa tres botons a l'ordre de tabulació. Seria millor un arbre amb fletxes (`role="tree"`).
- L'editor no té anell de focus, a banda del cursor i del «+». És una decisió conscient per no emmarcar el text.

## 15. Imatges i signatura (27/11/2026)

- **On es desen:** a `adjunts/`, al costat del document, amb una ruta relativa. No a `.quire/`, que és prescindible: el document no pot dependre d'una carpeta que es pot esborrar, i així Obsidian o qualsevol altre editor mostra les imatges. La carpeta `adjunts/` no surt a l'arbre de la biblioteca.
- **Format de la imatge:** `![text alternatiu](adjunts/foto.png "60% · dreta")`. La mida (percentatge de l'amplada del text) i l'alineació van al títol, en paraules, només quan no són les de per defecte (amplada natural fins al 100 %, centrada). Un títol propi es conserva: `"Foto de l'equip | 40%"`.
- **Format de la signatura:** canvia respecte de la secció 9 (que deia `::: signature id=…`, amb la imatge només a `.quire/signatures/`):
  ```markdown
  ::: signature name="Laia Ferrer" role="Responsable de projectes" place="Barcelona" date="2026-11-27"
  ![Signatura](adjunts/signatura-laia-ferrer.png)
  :::
  ```
  Així el document porta la seva còpia. `.quire/signatures/` només guarda la llista de «Signatures desades» (PNG + JSON).
- **Lectura:** el backend (`read_asset`) retorna la imatge com a URL de dades i només llegeix imatges de dins de la biblioteca (admet `..` mentre no en surti, i rutes amb `%20`). La interfície les guarda en memòria per document. Així l'HTML exportat i el PDF porten les imatges a dins, sense dependre de rutes.
- **Paginació:** una imatge o signatura és un bloc que no es parteix. Si no cap, baixa al full següent, i mai pot ser més alta que l'espai útil del full (`--pcontenth`). Quan una imatge acaba de carregar es torna a paginar.
- **Enganxar HTML amb imatges `data:`:** no s'accepten com a imatge (acabarien dins del `.md`). Les imatges enganxades com a fitxer sí: es desen a `adjunts/`.

## 16. Notes al peu (27/11/2026)

- **Format:** Markdown estàndard (`text[^1]` i `[^1]: nota`), el que entenen Obsidian, GitHub i Pandoc. Les etiquetes es renumeren 1, 2, 3… en desar i les definicions s'escriuen totes al final, en ordre.
- **Model a l'editor:** cada crida és un node en línia (`footnote`) que porta el text de la seva nota. El número és una decoració (`data-n`) calculada per ordre d'aparició, de manera que és igual a Flux, a Pàgina, al PDF i a l'HTML.
- **Paginació:** cada bloc diu quines notes crida i a quina línia (`MeasuredBlock.notes`). `layoutBlocks` resta del full l'alçada de les notes i la ratlla de separació (`noteSep`, mesurada); si una nota no hi cap, la línia que la crida passa al full següent. Torna `notePage` (full de cada nota) i `notesH` (alçada de les notes de cada full). Les notes es dibuixen absolutes a baix de l'espai útil del full (`.pg-notes`), a la vista Pàgina i a `buildPages`.
- **Límits:** el text de la nota és text pla en una sola línia (el format Markdown dins de la nota es desa però es mostra tal qual). Una nota més alta que un full sencer no es parteix.

## 17. Índex automàtic (27/11/2026)

- **Format:** `::: toc` i `:::` (opcional `levels=1`, `2` o `3`; per defecte 3). En desar s'hi escriu la llista dels títols com una llista Markdown niada, perquè altres editors mostrin un índex llegible. En llegir s'ignora: l'índex surt sempre dels títols reals del document.
- **Model a l'editor:** node de bloc atòmic (`toc`) amb una vista pròpia. Llista els títols de primer nivell (els mateixos que numera «Numera els títols»; un títol dins d'una cita no hi surt). Es refà a cada canvi del document.
- **Números de pàgina:** després de paginar, la vista Pàgina passa el full de cada bloc (`layout.pageOf`) a `setTocPages`, i cada entrada mostra `pageOf[índex del títol] + 1`, el mateix número que `{pàgina}` del peu. Els números van en una columna d'amplada fixa, de manera que posar-los no canvia l'alçada de l'índex i la paginació no torna a començar. A Flux no hi ha números ni punts guia.
- **Exportació:** el PDF i l'HTML copien la vista, amb els números. `buildPages` posa `id="sec-N"` als títols i les entrades de l'índex hi enllacen.
- **Límits:** els nivells encara no tenen control a la interfície. (Des del 27/11 l'índex ja es parteix entre fulls: secció 18.)

## 18. Citacions i bibliografia (27/11/2026)

- **Format, el de Pandoc,** perquè el document es pugui convertir amb Pandoc i altres eines sense perdre res:
  ```markdown
  ---
  references:
    - id: ferrer2020
      type: book
      author:
        - family: Ferrer
          given: Laia
      issued: {date-parts: [[2020]]}
      title: L'atenció lenta
      publisher: Edicions 62
  page:
    cite: apa
  ---

  Com diu Ferrer [@ferrer2020, p. 23]…

  ::: bibliography
  - Ferrer, L. (2020). *L'atenció lenta.* Edicions 62.
  :::
  ```
  Les fonts són del document (no de la biblioteca): així el fitxer és autosuficient. La llista de dins de `::: bibliography` es regenera en desar.
- **Estils:** APA 7 adaptat al català («i» entre autors, «s. d.» sense data, «et al.» a partir de tres autors, «p.» i «pp.» davant de les pàgines) i numèric per ordre de primera cita. Formatar és una funció pura (`src/lib/cite.ts`) amb proves.
- **A l'editor:** la cita és un node en línia (`citation`) amb la llista de claus i pàgines; el text visible és una decoració (`data-label`), igual a Flux, Pàgina, PDF i HTML. La bibliografia és un node de bloc amb vista pròpia que es refà quan canvien les cites, les fonts o l'estil (`setCiteData`).
- **Partir blocs generats:** l'índex i la bibliografia es parteixen per entrades. Com que són àtoms (sense posicions a dins), l'espai entre fulls no pot ser una decoració de ProseMirror: es posa directament al DOM del bloc (`src/editor/listblock.ts`), i el PDF i l'HTML tallen al mateix punt del DOM.
- **Pendent:** fonts compartides entre documents, importar per DOI o BibTeX/Zotero, més estils (CSL complet amb `citeproc-js` si cal), desambiguació 2020a/2020b.

## 19. Nom i logo nous (27/11/2026)

L'app passa a dir-se **Inkfold** (abans, Quire, que ja era el nom d'una app de tasques). La carpeta de dades de cada biblioteca passa de `.quire/` a `.inkfold/` i es migra sola en obrir la biblioteca; l'identificador de l'app és `cat.inkfold.app`. El logo és un plec de fulls obert amb una gota de tinta, sobre el verd de l'accent (`src-tauri/icons/inkfold.svg`). Detalls a `docs/ESTAT.md`.
