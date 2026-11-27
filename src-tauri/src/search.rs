//! Cerca literal dins d'una carpeta. Treballa sobre el text "net" del Markdown
//! (sense `**`, `#`, enllaços...) perquè coincideixi amb el que es veu a l'editor,
//! i pot ignorar accents i majúscules: «temps lent» troba «Temps lènt».

use crate::vault::{rel_of, resolve, Res, APP_DIR};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use unicode_normalization::UnicodeNormalization;
use walkdir::WalkDir;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Query {
    pub folder: String,
    pub text: String,
    pub mode: String, // "exact" | "any"
    pub ignore_accents: bool,
    pub case_sensitive: bool,
}

#[derive(Serialize, Debug)]
pub struct Hit {
    pub line: usize,
    pub before: String,
    pub matched: String,
    pub after: String,
    /// Ordre de l'aparició dins del document (per saltar-hi a l'editor).
    pub occurrence: usize,
}

#[derive(Serialize, Debug)]
pub struct DocHits {
    pub path: String,
    pub title: String,
    pub folder: String,
    pub total: usize,
    pub in_title: bool,
    pub hits: Vec<Hit>,
}

#[derive(Serialize, Debug)]
pub struct Results {
    pub docs: Vec<DocHits>,
    pub total: usize,
    pub files_scanned: usize,
}

/// Plega cada caràcter mantenint la correspondència 1:1 amb l'original.
pub fn fold(chars: &[char], accents: bool, case_sensitive: bool) -> Vec<char> {
    chars
        .iter()
        .map(|&ch| {
            let mut c = ch;
            if !case_sensitive {
                let mut low = ch.to_lowercase();
                if let (Some(l), None) = (low.next(), low.next()) {
                    c = l;
                }
            }
            if accents {
                let cs = c.to_string();
                let mut base = cs.nfd().filter(|x| !is_combining(*x));
                if let (Some(b), None) = (base.next(), base.next()) {
                    c = b;
                }
            }
            c
        })
        .collect()
}

fn is_combining(c: char) -> bool {
    matches!(c as u32, 0x0300..=0x036F | 0x1AB0..=0x1AFF | 0x1DC0..=0x1DFF | 0x20D0..=0x20FF | 0xFE20..=0xFE2F)
}

/// Separa el frontmatter YAML del cos.
pub fn split_frontmatter(src: &str) -> (&str, &str) {
    if let Some(rest) = src.strip_prefix("---\n").or_else(|| src.strip_prefix("---\r\n")) {
        for (i, _) in rest.match_indices("\n---") {
            let after = &rest[i + 4..];
            if after.is_empty() || after.starts_with('\n') || after.starts_with("\r\n") {
                let body = after.trim_start_matches(['\r', '\n']);
                return (&rest[..i], body);
            }
        }
    }
    ("", src)
}

pub fn title_of(front: &str, path: &Path) -> String {
    for l in front.lines() {
        if let Some(v) = l.strip_prefix("title:") {
            let v = v.trim().trim_matches(|c| c == '"' || c == '\'');
            if !v.is_empty() {
                return v.to_string();
            }
        }
    }
    path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default()
}

/// Treu la sintaxi Markdown més habitual d'una línia.
pub fn plain_line(line: &str) -> String {
    let mut s = line.trim_start();
    // blocs: títols, cites, llistes, tasques
    loop {
        let before = s;
        s = s.trim_start_matches('>').trim_start();
        let hashes = s.chars().take_while(|&c| c == '#').count();
        if (1..=6).contains(&hashes) && s[hashes..].starts_with(' ') {
            s = s[hashes..].trim_start();
        }
        for m in ["- [ ] ", "- [x] ", "- [X] ", "- ", "* ", "+ "] {
            if let Some(r) = s.strip_prefix(m) {
                s = r;
            }
        }
        let digits = s.chars().take_while(|c| c.is_ascii_digit()).count();
        if digits > 0 && (s[digits..].starts_with(". ") || s[digits..].starts_with(") ")) {
            s = &s[digits + 2..];
        }
        if s == before {
            break;
        }
    }
    if s.starts_with("```") || s == "---" || s == "***" {
        return String::new();
    }
    let c: Vec<char> = s.chars().collect();
    let mut out = String::with_capacity(s.len());
    let mut i = 0;
    while i < c.len() {
        // ![alt](url) → (res)  ·  [text](url) → text  ·  [[nota]] → nota
        if c[i] == '!' && c.get(i + 1) == Some(&'[') {
            if let Some((_, end)) = link_at(&c, i + 1) {
                i = end;
                continue;
            }
        }
        if c[i] == '[' && c.get(i + 1) == Some(&'[') {
            if let Some(close) = (i + 2..c.len().saturating_sub(1)).find(|&j| c[j] == ']' && c[j + 1] == ']') {
                let inner: String = c[i + 2..close].iter().collect();
                out.push_str(inner.split('|').next_back().unwrap_or(""));
                i = close + 2;
                continue;
            }
        }
        if c[i] == '[' {
            if let Some((text, end)) = link_at(&c, i) {
                out.push_str(&text);
                i = end;
                continue;
            }
        }
        if matches!(c[i], '*' | '`') || (c[i] == '~' && c.get(i + 1) == Some(&'~')) {
            i += if c[i] == '~' { 2 } else { 1 };
            continue;
        }
        if c[i] == '_' {
            let prev_word = i > 0 && c[i - 1].is_alphanumeric();
            let next_word = c.get(i + 1).is_some_and(|x| x.is_alphanumeric());
            if !(prev_word && next_word) {
                i += 1;
                continue;
            }
        }
        if c[i] == '\\' && i + 1 < c.len() {
            out.push(c[i + 1]);
            i += 2;
            continue;
        }
        out.push(c[i]);
        i += 1;
    }
    out
}

fn link_at(c: &[char], i: usize) -> Option<(String, usize)> {
    let close = (i + 1..c.len()).find(|&j| c[j] == ']')?;
    if c.get(close + 1) != Some(&'(') {
        return None;
    }
    let end = (close + 2..c.len()).find(|&j| c[j] == ')')?;
    Some((c[i + 1..close].iter().collect(), end + 1))
}

fn find_all(hay: &[char], needle: &[char]) -> Vec<usize> {
    let mut out = vec![];
    if needle.is_empty() || needle.len() > hay.len() {
        return out;
    }
    let mut i = 0;
    while i + needle.len() <= hay.len() {
        if hay[i..i + needle.len()] == *needle {
            out.push(i);
            i += needle.len();
        } else {
            i += 1;
        }
    }
    out
}

pub fn search(root: &Path, q: &Query) -> Res<Results> {
    let base = resolve(root, &q.folder)?;
    let terms: Vec<Vec<char>> = if q.mode == "any" {
        q.text.split_whitespace().map(|t| fold(&t.chars().collect::<Vec<_>>(), q.ignore_accents, q.case_sensitive)).collect()
    } else {
        let t = q.text.trim();
        if t.is_empty() { vec![] } else { vec![fold(&t.chars().collect::<Vec<_>>(), q.ignore_accents, q.case_sensitive)] }
    };
    let mut res = Results { docs: vec![], total: 0, files_scanned: 0 };
    if terms.is_empty() {
        return Ok(res);
    }
    let walker = WalkDir::new(&base).into_iter().filter_entry(|e| {
        let n = e.file_name().to_string_lossy();
        e.depth() == 0 || !(n.starts_with('.') || n == APP_DIR)
    });
    for e in walker.flatten() {
        let p = e.path();
        if !e.file_type().is_file() || !p.extension().is_some_and(|x| x.eq_ignore_ascii_case("md")) {
            continue;
        }
        let Ok(src) = fs::read_to_string(p) else { continue };
        res.files_scanned += 1;
        let (front, body) = split_frontmatter(&src);
        let title = title_of(front, p);
        let title_f = fold(&title.chars().collect::<Vec<_>>(), q.ignore_accents, q.case_sensitive);
        let in_title = terms.iter().any(|t| !find_all(&title_f, t).is_empty());
        let mut hits = vec![];
        let mut total = 0;
        let mut in_code = false;
        for (ln, raw) in body.lines().enumerate() {
            if raw.trim_start().starts_with("```") {
                in_code = !in_code;
                continue;
            }
            let line = if in_code { raw.to_string() } else { plain_line(raw) };
            if line.trim().is_empty() {
                continue;
            }
            let orig: Vec<char> = line.chars().collect();
            let folded = fold(&orig, q.ignore_accents, q.case_sensitive);
            let mut found: Vec<(usize, usize)> = vec![];
            for t in &terms {
                for s in find_all(&folded, t) {
                    found.push((s, s + t.len()));
                }
            }
            found.sort();
            for (s, e) in found {
                if hits.len() < 50 {
                    let a = s.saturating_sub(70);
                    let b = (e + 90).min(orig.len());
                    let pre: String = orig[a..s].iter().collect();
                    let post: String = orig[e..b].iter().collect();
                    hits.push(Hit {
                        line: ln + 1,
                        before: if a > 0 { format!("…{}", pre.trim_start()) } else { pre },
                        matched: orig[s..e].iter().collect(),
                        after: if b < orig.len() { format!("{}…", post.trim_end()) } else { post },
                        occurrence: total,
                    });
                }
                total += 1;
            }
        }
        if total > 0 || in_title {
            res.total += total;
            let rel = rel_of(root, p);
            let folder = rel.rsplit_once('/').map(|(f, _)| f.to_string()).unwrap_or_default();
            res.docs.push(DocHits { path: rel, title, folder, total, in_title, hits });
        }
    }
    res.docs.sort_by(|a, b| b.total.cmp(&a.total).then(a.title.cmp(&b.title)));
    Ok(res)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plega_accents_i_majuscules() {
        let s: Vec<char> = "Temps LÈNT, l·lusió".chars().collect();
        let f: String = fold(&s, true, false).into_iter().collect();
        assert_eq!(f, "temps lent, l·lusio");
        assert_eq!(fold(&s, true, false).len(), s.len());
    }

    #[test]
    fn treu_sintaxi_markdown() {
        assert_eq!(plain_line("## Per què **escric** a poc a poc"), "Per què escric a poc a poc");
        assert_eq!(plain_line("- Llegint [[Ritme i atenció]] i [web](https://x.cat)"), "Llegint Ritme i atenció i web");
        assert_eq!(plain_line("> *cita* amb `codi` i snake_case"), "cita amb codi i snake_case");
        assert_eq!(plain_line("1. Primer pas"), "Primer pas");
    }

    #[test]
    fn separa_frontmatter() {
        let (f, b) = split_frontmatter("---\ntitle: Hola\n---\n\nCos\n");
        assert_eq!(f, "title: Hola");
        assert_eq!(b, "Cos\n");
        assert_eq!(split_frontmatter("Sense front").1, "Sense front");
    }

    #[test]
    fn cerca_a_una_carpeta() {
        let d = tempfile::tempdir().unwrap();
        fs::create_dir_all(d.path().join("A/B")).unwrap();
        fs::create_dir_all(d.path().join("C")).unwrap();
        fs::write(d.path().join("A/u.md"), "---\ntitle: Primer\n---\nEl **temps lent** i el Temps lènt.\n").unwrap();
        fs::write(d.path().join("A/B/dos.md"), "res de temps-lent\nperò temps lent sí").unwrap();
        fs::write(d.path().join("C/fora.md"), "temps lent").unwrap();
        let q = |folder: &str, accents| Query { folder: folder.into(), text: "temps lent".into(), mode: "exact".into(), ignore_accents: accents, case_sensitive: false };
        let r = search(d.path(), &q("A", true)).unwrap();
        assert_eq!(r.total, 3);
        assert_eq!(r.docs.len(), 2);
        assert_eq!(r.docs[0].title, "Primer");
        assert_eq!(r.docs[0].hits[1].occurrence, 1);
        let r2 = search(d.path(), &q("A", false)).unwrap();
        assert_eq!(r2.total, 2);
        assert_eq!(search(d.path(), &q("", true)).unwrap().total, 4);
    }
}
