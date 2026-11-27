<p align="center">
  <img src="src-tauri/icons/inkfold.svg" width="96" alt="Logo de Inkfold">
</p>

<h1 align="center">Inkfold</h1>

<p align="center">Un procesador de textos de escritorio que guarda tus documentos como archivos Markdown en tu propia carpeta.</p>

---

Escribe sin distracciones en la vista **Flujo** o mira el documento paginado, tal como saldrá impreso, en la vista **Página**. Exporta a PDF, Word, HTML o Markdown.

## Funciones

- Editor con tablas, imágenes, firmas, notas al pie, citas y bibliografía, índice automático, columnas y comentarios.
- Plantillas de página, márgenes, encabezado y pie, y paginación exacta.
- Historial de versiones de cada documento.
- IA con Claude: corrige según el idioma, ayuda a redactar y propone un diseño.
- Tus archivos son `.md` normales: puedes abrirlos con cualquier editor.

## Cómo arrancarlo

Necesitas Node 20+ y Rust.

```bash
npm install
npm run tauri dev     # desarrollo
npm run tauri build   # instalador para Mac o Windows
```

Hecho con Tauri 2, React y Tiptap.
