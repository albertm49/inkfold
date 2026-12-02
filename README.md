<p align="center">
  <img src="src-tauri/icons/quire-notes.svg" width="96" alt="Quire Notes logo">
</p>

<h1 align="center">Quire Notes</h1>

<p align="center">A desktop word processor that keeps your documents as Markdown files in your own folder.</p>

---

Write without distractions in **Flow** view, or see the document paginated, exactly as it will print, in **Page** view. Export to PDF, Word, HTML or Markdown.

## Features

- Opens Word documents (.docx) by converting them to Markdown next to the original.
- Presentations: slides with layouts, free text and image boxes, themes, speaker notes and a fullscreen present mode. Export to PowerPoint (.pptx) and PDF, and open .pptx files (converted to Markdown next to the original).
- Editor with tables, images (with text wrapping or placed freely on the page), signatures, footnotes, citations and bibliography (APA, Chicago, numeric; BibTeX and DOI import), automatic table of contents, columns and comments.
- Page templates, margins, header and footer, newspaper-style columns and exact pagination.
- Knowledge network: `[[links]]` between documents, backlinks, a library graph and typed properties.
- Version history for every document.
- AI with your own key for Claude, ChatGPT or Gemini: language-aware proofreading, writing help and design proposals.
- Interface in Catalan, Spanish or English.
- Google Drive sync for a library folder (limited permission: Quire Notes only sees the files it creates).
- Your files are plain `.md`: open them with any editor (they work in Obsidian too).

## Getting started

You need Node 20+ and Rust.

```bash
npm install
npm run tauri dev     # development
npm run tauri build   # installer for Mac or Windows
```

Built with Tauri 2, React and Tiptap.
