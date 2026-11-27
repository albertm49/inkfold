# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

App d'escriptori amb Tauri 2 (WebKit a macOS, WebView2 a Windows). Les convencions de finestra, dreceres i diàlegs han de ser les del sistema: ⌘ a Mac, Ctrl a Windows.

## Users

De moment, una sola persona: l'autor, que hi fa de tot en català. Notes ràpides, assaigs, documents de feina (informes, actes, cartes, treballs) i, més endavant, presentacions i apunts de cursos. Treballa amb Mac i Windows, amb trackpad o ratolí i teclat. No fa servir tauleta ni llapis. Comercialitzar-lo és una possibilitat llunyana i no decidida, així que no ha de condicionar cap decisió d'ara.

## Product Purpose

Un sol lloc per escriure, ordenar i trobar tot el que penses i produeixes, amb els fitxers sempre teus (Markdown en una carpeta normal). L'objectiu és poder escriure com en un processador de text de debò (flux continu, pàgines, PDF i Word) i, quan cal, amb tota llibertat sobre el full. Ha d'anar bé encara que s'hi vagin afegint moltes eines.

## Positioning

Junta tres coses que normalment estan separades: un espai de coneixement en fitxers locals (com Obsidian), un processador de text amb pàgina real i exportació fidel (com Word o Pages) i un full on pots escriure on vulguis. Tot en català i amb una IA que proposa i no imposa (els canvis sempre es revisen abans d'aplicar-se).

## Operating Context

- Sessions llargues d'escriptura amb teclat, de vegades en mode enfocament.
- Documents que s'envien a altres persones: el PDF ha de sortir idèntic a la vista de pàgina.
- Cerca de frases exactes dins d'una carpeta concreta.
- Apunts mentre escolta un curs, una reunió o un vídeo a l'ordinador (funció prevista).
- Presentacions que es puguin obrir i editar com un PowerPoint (funció prevista).
- Obrir documents de Word (.docx) i fitxers de Google Drive, editar-los a Inkfold i que es desin al mateix lloc (funció prevista).
- Fer servir l'app en castellà o en anglès (funció prevista).

## Capabilities and Constraints

- Font de veritat: fitxers `.md` amb frontmatter YAML. Tot el que no és Markdown estàndard va en blocs llegibles (`::: tipus atributs … :::`), en metadades o a `.inkfold/`. Un fitxer obert amb un altre editor no pot perdre res.
- Fet: biblioteca, editor ric, notes ràpides, cerca a la carpeta, vista de pàgina editable, estils de pàgina, salts de pàgina, exportació a PDF, HTML i Markdown.
- Previst (vegeu `docs/fase-0-arquitectura.md`): taules, imatges i retoc amb IA, signatura, notes al peu, índex, bibliografia, Word, versions, comentaris, enllaços i graf, correctors i IA, Excel, signatura digital.
- Nou, sense fase assignada: escriptura lliure sobre el full, alineació del text, diapositives editables amb dissenys suggerits per la IA, el mode «Escolta» (transcripció del micròfon o del so de l'ordinador amb apunts automàtics), **idioma de la interfície** (català, castellà i anglès), **lectura de .docx** (Word) i **connexió amb Google Drive** (obrir, editar i desar-hi els fitxers).
- Sense decidir: on es fa la transcripció (al mateix ordinador o amb un servei extern), el format de fitxer de les diapositives, i com conviuen els fitxers de Drive i de Word amb la regla «`.md` com a font de veritat» (vegeu ESTAT, tasca 5).

## Brand Commitments

- Nom: Inkfold.
- Interfície i textos en català natural, en segona persona i sense tecnicismes.
- El sistema visual «taula de treball de paper» del mockup v1/v2 (`mockup/`, `src/styles.css`) és el món visual vigent.

## Evidence on Hand

- Mockups aprovats: `mockup/index.html`.
- Arquitectura i decisions: `docs/fase-0-arquitectura.md`.
- No hi ha usuaris, testimonis ni dades reals de tercers; no se n'han d'inventar.

## Product Principles

1. **Els fitxers són teus.** Res no pot quedar atrapat en un format que només entengui Inkfold.
2. **Escriure primer.** Les eines apareixen quan les necessites i desapareixen quan escrius; el full és el protagonista.
3. **El que veus és el que surt.** Pantalla, PDF i Word comparteixen un sol motor.
4. **La IA proposa, tu decideixes.** Cap canvi s'aplica sense revisió.
5. **Créixer sense omplir-se.** Cada funció nova ha de tenir un lloc previst a l'estructura, no un botó nou a la vista.
