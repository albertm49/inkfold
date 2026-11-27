// Xarxa de coneixement: els enllaços `[[Nom del document]]` de tota la biblioteca.
// Aquí només es llegeixen els fitxers i se n'extreuen els enllaços (amb la línia on són, per
// mostrar-ne el context) i el frontmatter en brut; la interfície resol cada enllaç a un document,
// calcula els backlinks i dibuixa el graf.
use crate::assets::ASSETS_DIR;
use crate::vault::{rel_of, Res, Vault, NOTES_DIR};
use serde::Serialize;
use std::fs;
use std::path::Path;
use std::time::UNIX_EPOCH;

#[derive(Serialize, Debug, PartialEq)]
pub struct LinkRef {
    /// El que hi ha abans de `|` (pot portar `#apartat`).
    pub target: String,
    pub label: Option<String>,
    /// Línia (comptant des de 0) i text de la línia, per mostrar el context.
    pub line: usize,
    pub context: String,
}

#[derive(Serialize)]
pub struct DocLinks {
    pub path: String,
    /// Frontmatter YAML tal com és al fitxer (la interfície el llegeix).
    pub front: String,
    pub links: Vec<LinkRef>,
    pub modified: u64,
    pub words: usize,
}

/// Enllaços d'un text Markdown. No en busca dins del codi (blocs ``` i `codi` en línia).
pub fn extract_links(md: &str) -> Vec<LinkRef> {
    let mut out = vec![];
    let mut fence: Option<&str> = None;
    for (i, line) in md.lines().enumerate() {
        let t = line.trim_start();
        if let Some(f) = fence {
            if t.starts_with(f) {
                fence = None;
            }
            continue;
        }
        if t.starts_with("```") {
            fence = Some("```");
            continue;
        }
        if t.starts_with("~~~") {
            fence = Some("~~~");
            continue;
        }
        // Treu el codi en línia, conservant la llargada (per no desquadrar res).
        let mut clean = String::with_capacity(line.len());
        let mut in_code = false;
        for ch in line.chars() {
            if ch == '`' {
                in_code = !in_code;
                clean.push(' ');
            } else {
                clean.push(if in_code { ' ' } else { ch });
            }
        }
        let mut rest = clean.as_str();
        while let Some(s) = rest.find("[[") {
            let after = &rest[s + 2..];
            let Some(e) = after.find("]]") else { break };
            let inner = &after[..e];
            rest = &after[e + 2..];
            if inner.is_empty() || inner.contains('[') || inner.contains('\n') {
                continue;
            }
            let (target, label) = match inner.split_once('|') {
                Some((a, b)) => (a.trim(), Some(b.trim().to_string()).filter(|x| !x.is_empty())),
                None => (inner.trim(), None),
            };
            if target.is_empty() {
                continue;
            }
            let ctx: String = line.trim().chars().take(240).collect();
            out.push(LinkRef { target: target.to_string(), label, line: i, context: ctx });
        }
    }
    out
}

fn split_front(src: &str) -> (&str, &str) {
    let s = src.strip_prefix('\u{feff}').unwrap_or(src);
    if let Some(rest) = s.strip_prefix("---\n").or_else(|| s.strip_prefix("---\r\n")) {
        for (idx, _) in rest.match_indices("\n---") {
            let after = &rest[idx + 4..];
            if after.is_empty() || after.starts_with('\n') || after.starts_with("\r\n") || after.trim_start_matches([' ', '\t']).starts_with('\n') {
                let body = after.trim_start_matches([' ', '\t', '\r']).strip_prefix('\n').unwrap_or(after);
                return (&rest[..idx], body);
            }
        }
    }
    ("", s)
}

/// Plega majúscules i accents per comparar noms («Ritme i atenció» = «ritme i atencio»).
pub fn fold_name(s: &str) -> String {
    use unicode_normalization::UnicodeNormalization;
    s.trim().to_lowercase().nfd().filter(|c| !unicode_normalization::char::is_combining_mark(*c)).collect()
}

fn walk_md(root: &Path, dir: &Path, top: bool, out: &mut Vec<std::path::PathBuf>) {
    let Ok(rd) = fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') || (top && name == NOTES_DIR) || name == ASSETS_DIR {
            continue;
        }
        let p = e.path();
        match e.file_type() {
            Ok(ft) if ft.is_dir() => walk_md(root, &p, false, out),
            Ok(ft) if ft.is_file() && name.to_lowercase().ends_with(".md") => out.push(p),
            _ => {}
        }
    }
}

impl Vault {
    /// Tots els documents de la biblioteca amb els seus enllaços i el frontmatter.
    pub fn link_index(&self) -> Res<Vec<DocLinks>> {
        let mut files = vec![];
        walk_md(&self.root, &self.root, true, &mut files);
        let mut out = Vec::with_capacity(files.len());
        for p in files {
            let Ok(src) = fs::read_to_string(&p) else { continue };
            let (front, body) = split_front(&src);
            // Els enllaços del frontmatter (propietats com `autor: "[[Laia Ferrer]]"`) també compten.
            let mut links = extract_links(front);
            let off = if front.is_empty() { 0 } else { src[..src.len() - body.len()].lines().count() };
            for mut l in extract_links(body) {
                l.line += off;
                links.push(l);
            }
            let modified = fs::metadata(&p).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
            out.push(DocLinks { path: rel_of(&self.root, &p), front: front.to_string(), links, modified, words: body.split_whitespace().count() });
        }
        Ok(out)
    }

    /// En reanomenar un document, els enllaços que hi apuntaven (pel nom o per la ruta) passen a dir el
    /// nom nou. Conserva el text visible (`|…`) i l'apartat (`#…`). Torna els documents canviats.
    pub fn rewrite_links(&self, old_path: &str, new_path: &str) -> Res<Vec<String>> {
        let stem = |p: &str| p.rsplit('/').next().unwrap_or(p).trim_end_matches(".md").to_string();
        let old_name = fold_name(&stem(old_path));
        let old_full = fold_name(old_path.trim_end_matches(".md"));
        let new_name = stem(new_path);
        let new_full = new_path.trim_end_matches(".md").to_string();
        if old_name.is_empty() || fold_name(&new_name) == old_name && old_full == fold_name(&new_full) {
            return Ok(vec![]);
        }
        let mut files = vec![];
        walk_md(&self.root, &self.root, true, &mut files);
        let mut changed = vec![];
        for p in files {
            let Ok(src) = fs::read_to_string(&p) else { continue };
            if !src.contains("[[") {
                continue;
            }
            let mut out = String::with_capacity(src.len());
            let mut rest = src.as_str();
            let mut touched = false;
            while let Some(s) = rest.find("[[") {
                out.push_str(&rest[..s + 2]);
                let after = &rest[s + 2..];
                let Some(e) = after.find("]]") else {
                    rest = after;
                    continue;
                };
                let inner = &after[..e];
                if inner.contains('\n') || inner.contains('[') {
                    rest = after;
                    continue;
                }
                let (tgt, tail) = match inner.find(['|', '#']) {
                    Some(i) => (&inner[..i], &inner[i..]),
                    None => (inner, ""),
                };
                let f = fold_name(tgt);
                let replacement = if f == old_full && tgt.contains('/') {
                    Some(new_full.clone())
                } else if f == old_name {
                    Some(new_name.clone())
                } else {
                    None
                };
                match replacement {
                    Some(r) => {
                        out.push_str(&r);
                        out.push_str(tail);
                        touched = true;
                    }
                    None => out.push_str(inner),
                }
                out.push_str("]]");
                rest = &after[e + 2..];
            }
            out.push_str(rest);
            if touched {
                let rel = rel_of(&self.root, &p);
                self.write(&rel, &out)?;
                changed.push(rel);
            }
        }
        Ok(changed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extreu_enllacos_fora_del_codi() {
        let md = "Hola [[Ritme i atenció]] i [[Feina/Acta|l'acta]].\n```\n[[no]]\n```\nCodi `[[tampoc]]` i [[Altre#Apartat]]";
        let l = extract_links(md);
        let t: Vec<_> = l.iter().map(|x| (x.target.as_str(), x.label.as_deref(), x.line)).collect();
        assert_eq!(t, vec![("Ritme i atenció", None, 0), ("Feina/Acta", Some("l'acta"), 0), ("Altre#Apartat", None, 4)]);
    }

    #[test]
    fn index_i_reescriptura() {
        let d = tempfile::tempdir().unwrap();
        let v = Vault::new(d.path().to_path_buf()).unwrap();
        v.create_folder("", "Feina").unwrap();
        let a = v.create_doc("", "Assaig", "---\ntitle: Assaig\nautor: \"[[Laia]]\"\n---\n\nVeg. [[ritme I atencio|el ritme]] i [[Feina/Ritme i atenció#Inici]].\n").unwrap();
        let r = v.create_doc("Feina", "Ritme i atenció", "Sense enllaços").unwrap();
        let idx = v.link_index().unwrap();
        let da = idx.iter().find(|x| x.path == a).unwrap();
        assert!(da.front.contains("title: Assaig"));
        assert_eq!(da.links.len(), 3);
        assert_eq!(da.links[1].line, 5);
        let nr = v.rename(&r, "Ritmes").unwrap();
        let ch = v.rewrite_links(&r, &nr).unwrap();
        assert_eq!(ch, vec![a.clone()]);
        let c = v.read(&a).unwrap();
        assert!(c.contains("[[Ritmes|el ritme]]"), "{c}");
        assert!(c.contains("[[Feina/Ritmes#Inici]]"), "{c}");
        assert!(c.contains("[[Laia]]"));
    }
}
