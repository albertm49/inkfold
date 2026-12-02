//! Accés a la biblioteca: una carpeta normal del disc amb fitxers Markdown.
//! Tota ruta que arriba del frontend és relativa a l'arrel i es valida aquí,
//! de manera que mai es pot llegir ni escriure fora de la biblioteca.

use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};

pub const APP_DIR: &str = ".inkfold";
/// Nom antic de la carpeta de l'app (quan es deia Quire). En obrir una biblioteca es reanomena.
pub const OLD_APP_DIR: &str = ".quire";
/// Sufix dels fitxers temporals de l'escriptura atòmica.
pub const TMP_SUFFIX: &str = ".inkfold-tmp";
pub const NOTES_DIR: &str = "Notes ràpides";

#[derive(Debug)]
pub struct VaultError(pub String);
impl std::fmt::Display for VaultError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}
impl From<std::io::Error> for VaultError {
    fn from(e: std::io::Error) -> Self {
        VaultError(e.to_string())
    }
}
pub type Res<T> = Result<T, VaultError>;
pub fn err<T>(m: impl Into<String>) -> Res<T> {
    Err(VaultError(m.into()))
}

/// Registre dels fitxers que acabem d'escriure nosaltres, per no confondre'ls
/// amb canvis externs quan el vigilant de carpetes els detecta.
#[derive(Clone, Default)]
pub struct RecentWrites(Arc<Mutex<HashMap<PathBuf, Instant>>>);
impl RecentWrites {
    pub fn mark(&self, p: &Path) {
        let mut m = self.0.lock().unwrap();
        m.retain(|_, t| t.elapsed() < Duration::from_secs(10));
        m.insert(p.to_path_buf(), Instant::now());
    }
    pub fn is_recent(&self, p: &Path) -> bool {
        self.0
            .lock()
            .unwrap()
            .get(p)
            .is_some_and(|t| t.elapsed() < Duration::from_millis(1500))
    }
}

#[derive(Clone)]
pub struct Vault {
    pub root: PathBuf,
    pub recent: RecentWrites,
}

#[derive(Serialize, Clone, Debug)]
pub struct Node {
    pub name: String,
    pub path: String,
    pub kind: &'static str, // "folder" | "doc"
    pub children: Vec<Node>,
}

#[derive(Serialize, Clone, Debug)]
pub struct NoteFile {
    pub path: String,
    pub content: String,
    pub modified: u64,
}

/// Converteix una ruta relativa (amb "/") en absoluta, rebutjant `..`, rutes absolutes i noms ocults.
pub fn resolve(root: &Path, rel: &str) -> Res<PathBuf> {
    if rel.starts_with('/') || rel.contains('\\') {
        return err("Ruta no vàlida");
    }
    let rel = rel.trim_end_matches('/');
    let mut out = root.to_path_buf();
    if rel.is_empty() {
        return Ok(out);
    }
    for c in Path::new(rel).components() {
        match c {
            Component::Normal(s) => {
                let s = s.to_string_lossy();
                if s.starts_with('.') && s != APP_DIR {
                    return err("No es poden fer servir noms ocults");
                }
                out.push(s.as_ref());
            }
            _ => return err("Ruta no vàlida"),
        }
    }
    Ok(out)
}

pub fn rel_of(root: &Path, abs: &Path) -> String {
    abs.strip_prefix(root)
        .unwrap_or(abs)
        .components()
        .map(|c| c.as_os_str().to_string_lossy().into_owned())
        .collect::<Vec<_>>()
        .join("/")
}

/// Neteja un títol perquè sigui un nom de fitxer vàlid a Mac, Windows i Linux.
pub fn safe_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '-',
            c if c.is_control() => ' ',
            c => c,
        })
        .collect();
    let mut s = cleaned.trim().trim_start_matches('.').trim().to_string();
    if s.chars().count() > 120 {
        s = s.chars().take(120).collect::<String>().trim_end().to_string();
    }
    if s.is_empty() { "Sense títol".into() } else { s }
}

pub fn unique(dir: &Path, stem: &str, ext: &str) -> PathBuf {
    let mk = |n: usize| {
        if n == 1 { dir.join(format!("{stem}{ext}")) } else { dir.join(format!("{stem} {n}{ext}")) }
    };
    let mut n = 1;
    while mk(n).exists() {
        n += 1;
    }
    mk(n)
}

impl Vault {
    pub fn new(root: PathBuf) -> Res<Self> {
        if !root.is_dir() {
            return err("La carpeta no existeix");
        }
        // Biblioteques de quan l'app es deia Quire: la carpeta `.quire` passa a ser `.inkfold`.
        let old = root.join(OLD_APP_DIR);
        if old.is_dir() && !root.join(APP_DIR).exists() {
            let _ = fs::rename(&old, root.join(APP_DIR));
        }
        fs::create_dir_all(root.join(APP_DIR))?;
        Ok(Vault { root, recent: RecentWrites::default() })
    }

    pub fn tree(&self) -> Res<Vec<Node>> {
        fn walk(root: &Path, dir: &Path, top: bool) -> Res<Vec<Node>> {
            let mut folders = vec![];
            let mut docs = vec![];
            for e in fs::read_dir(dir)? {
                let e = e?;
                let name = e.file_name().to_string_lossy().into_owned();
                // Les carpetes `adjunts/` guarden les imatges dels documents: no són part de l'arbre.
                if name.starts_with('.') || (top && name == NOTES_DIR) || (e.file_type()?.is_dir() && name == crate::assets::ASSETS_DIR) {
                    continue;
                }
                let p = e.path();
                let ft = e.file_type()?;
                if ft.is_dir() {
                    folders.push(Node { name, path: rel_of(root, &p), kind: "folder", children: walk(root, &p, false)? });
                } else if ft.is_file() && name.to_lowercase().ends_with(".md") {
                    docs.push(Node { name: name[..name.len() - 3].to_string(), path: rel_of(root, &p), kind: "doc", children: vec![] });
                } else if ft.is_file() && name.to_lowercase().ends_with(".docx") && !name.starts_with("~$") {
                    // Documents de Word: surten a la llista i, en obrir-los, es converteixen en un .md al costat.
                    docs.push(Node { name: name[..name.len() - 5].to_string(), path: rel_of(root, &p), kind: "docx", children: vec![] });
                } else if ft.is_file() && name.to_lowercase().ends_with(".pptx") && !name.starts_with("~$") {
                    // Presentacions de PowerPoint: igual, es converteixen en una presentació de Quire Notes al costat.
                    docs.push(Node { name: name[..name.len() - 5].to_string(), path: rel_of(root, &p), kind: "pptx", children: vec![] });
                } else if ft.is_file() && name.to_lowercase().ends_with(".pdf") {
                    // PDFs: es llegeixen i se subratllen dins de l'app (les notes van a un .md al costat).
                    docs.push(Node { name: name[..name.len() - 4].to_string(), path: rel_of(root, &p), kind: "pdf", children: vec![] });
                }
            }
            let key = |n: &Node| n.name.to_lowercase();
            folders.sort_by_key(key);
            docs.sort_by_key(key);
            folders.extend(docs);
            Ok(folders)
        }
        walk(&self.root, &self.root, true)
    }

    /// Un document de Word de la biblioteca, en base64 (per convertir-lo a la interfície).
    pub fn read_docx(&self, rel: &str) -> Res<String> {
        use base64::Engine;
        let low = rel.to_lowercase();
        if !low.ends_with(".docx") && !low.ends_with(".pptx") && !low.ends_with(".pdf") {
            return err("Només es poden llegir documents .docx, .pptx o .pdf");
        }
        let p = resolve(&self.root, rel)?;
        Ok(base64::engine::general_purpose::STANDARD.encode(fs::read(p)?))
    }

    pub fn read(&self, rel: &str) -> Res<String> {
        Ok(fs::read_to_string(resolve(&self.root, rel)?)?)
    }

    /// Escriptura atòmica: fitxer temporal al mateix directori + rename.
    /// Si l'ordinador s'apaga a mig desar, el document anterior queda intacte.
    pub fn write(&self, rel: &str, content: &str) -> Res<()> {
        let path = resolve(&self.root, rel)?;
        let dir = path.parent().ok_or_else(|| VaultError("Ruta no vàlida".into()))?;
        fs::create_dir_all(dir)?;
        let tmp = dir.join(format!(".{}{}", path.file_name().unwrap().to_string_lossy(), TMP_SUFFIX));
        {
            let mut f = fs::File::create(&tmp)?;
            f.write_all(content.as_bytes())?;
            f.sync_all()?;
        }
        self.recent.mark(&path);
        fs::rename(&tmp, &path)?;
        Ok(())
    }

    pub fn create_doc(&self, folder: &str, title: &str, content: &str) -> Res<String> {
        let dir = resolve(&self.root, folder)?;
        fs::create_dir_all(&dir)?;
        let p = unique(&dir, &safe_name(title), ".md");
        let rel = rel_of(&self.root, &p);
        self.write(&rel, content)?;
        Ok(rel)
    }

    pub fn create_folder(&self, parent: &str, name: &str) -> Res<String> {
        let dir = resolve(&self.root, parent)?;
        let p = unique(&dir, &safe_name(name), "");
        self.recent.mark(&p);
        fs::create_dir_all(&p)?;
        Ok(rel_of(&self.root, &p))
    }

    pub fn rename(&self, rel: &str, new_name: &str) -> Res<String> {
        let from = resolve(&self.root, rel)?;
        if rel.trim_matches('/').is_empty() || !from.exists() {
            return err("No existeix");
        }
        let is_doc = from.is_file();
        let name = safe_name(new_name);
        let dir = from.parent().unwrap();
        let target = if is_doc { dir.join(format!("{name}.md")) } else { dir.join(&name) };
        if target == from {
            return Ok(rel.to_string());
        }
        // Permet canviar només majúscules/minúscules en sistemes que no les distingeixen.
        let same_ignoring_case = target.to_string_lossy().to_lowercase() == from.to_string_lossy().to_lowercase();
        let target = if target.exists() && !same_ignoring_case {
            unique(dir, &name, if is_doc { ".md" } else { "" })
        } else {
            target
        };
        self.recent.mark(&from);
        self.recent.mark(&target);
        fs::rename(&from, &target)?;
        let new_rel = rel_of(&self.root, &target);
        // L'historial de versions segueix el document o la carpeta (vegeu versions.rs).
        self.move_versions(rel, &new_rel);
        // Un document que canvia de carpeta s'emporta les seves imatges (vegeu assets.rs).
        if target.is_file() && from.parent() != target.parent() {
            let _ = self.relink_after_move(rel, &new_rel);
        }
        Ok(new_rel)
    }

    pub fn move_to(&self, rel: &str, dest_folder: &str) -> Res<String> {
        let from = resolve(&self.root, rel)?;
        let dest = resolve(&self.root, dest_folder)?;
        if !from.exists() || !dest.is_dir() {
            return err("No es pot moure");
        }
        if dest.starts_with(&from) {
            return err("No es pot moure una carpeta dins d'ella mateixa");
        }
        let fname = from.file_name().unwrap().to_string_lossy().into_owned();
        let target = if dest.join(&fname).exists() {
            let (stem, ext) = match fname.strip_suffix(".md") {
                Some(s) if from.is_file() => (s.to_string(), ".md"),
                _ => (fname.clone(), ""),
            };
            unique(&dest, &stem, ext)
        } else {
            dest.join(&fname)
        };
        if target == from {
            return Ok(rel.to_string());
        }
        self.recent.mark(&from);
        self.recent.mark(&target);
        fs::rename(&from, &target)?;
        let new_rel = rel_of(&self.root, &target);
        // L'historial de versions segueix el document o la carpeta (vegeu versions.rs).
        self.move_versions(rel, &new_rel);
        // Un document que canvia de carpeta s'emporta les seves imatges (vegeu assets.rs).
        if target.is_file() && from.parent() != target.parent() {
            let _ = self.relink_after_move(rel, &new_rel);
        }
        Ok(new_rel)
    }

    /// No esborra mai del tot: mou a `.inkfold/paperera/` perquè es pugui recuperar.
    pub fn trash(&self, rel: &str) -> Res<String> {
        let from = resolve(&self.root, rel)?;
        if rel.trim_matches('/').is_empty() || !from.exists() {
            return err("No existeix");
        }
        let bin = self.root.join(APP_DIR).join("paperera");
        fs::create_dir_all(&bin)?;
        let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
        let fname = from.file_name().unwrap().to_string_lossy();
        let target = unique(&bin, &format!("{stamp} {fname}"), "");
        self.recent.mark(&from);
        fs::rename(&from, &target)?;
        let new_rel = rel_of(&self.root, &target);
        // Un document a la paperera s'hi emporta les imatges que només feia servir ell (no queden òrfenes a
        // `adjunts/`), i en restaurar-lo tornen amb ell.
        if target.is_file() {
            let _ = self.relink_after_move(rel, &new_rel);
        }
        Ok(new_rel)
    }

    pub fn restore(&self, trash_rel: &str, original_rel: &str) -> Res<String> {
        let from = resolve(&self.root, trash_rel)?;
        let to = resolve(&self.root, original_rel)?;
        if !from.starts_with(self.root.join(APP_DIR)) {
            return err("Només es pot restaurar des de la paperera");
        }
        if let Some(parent) = to.parent() {
            fs::create_dir_all(parent)?;
        }
        let target = if to.exists() {
            let name = to.file_name().unwrap().to_string_lossy().into_owned();
            let (stem, ext) = match name.strip_suffix(".md") {
                Some(s) => (s.to_string(), ".md"),
                None => (name.clone(), ""),
            };
            unique(to.parent().unwrap(), &stem, ext)
        } else {
            to
        };
        self.recent.mark(&target);
        fs::rename(&from, &target)?;
        let new_rel = rel_of(&self.root, &target);
        if target.is_file() {
            let _ = self.relink_after_move(trash_rel, &new_rel);
        }
        Ok(new_rel)
    }

    pub fn list_notes(&self) -> Res<Vec<NoteFile>> {
        let dir = self.root.join(NOTES_DIR);
        if !dir.is_dir() {
            return Ok(vec![]);
        }
        let mut out = vec![];
        for e in fs::read_dir(&dir)? {
            let e = e?;
            let p = e.path();
            let name = e.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') || !name.to_lowercase().ends_with(".md") || !p.is_file() {
                continue;
            }
            let modified = e
                .metadata()?
                .modified()
                .unwrap_or(SystemTime::UNIX_EPOCH)
                .duration_since(SystemTime::UNIX_EPOCH)
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            out.push(NoteFile { path: rel_of(&self.root, &p), content: fs::read_to_string(&p)?, modified });
        }
        out.sort_by(|a, b| b.path.cmp(&a.path));
        Ok(out)
    }

    pub fn create_note(&self, content: &str) -> Res<String> {
        let stamp = chrono::Local::now().format("%Y-%m-%d %H%M%S").to_string();
        let p = unique(&self.root.join(NOTES_DIR), &stamp, ".md");
        let rel = rel_of(&self.root, &p);
        self.write(&rel, content)?;
        Ok(rel)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vault() -> (tempfile::TempDir, Vault) {
        let d = tempfile::tempdir().unwrap();
        let v = Vault::new(d.path().to_path_buf()).unwrap();
        (d, v)
    }

    #[test]
    fn migra_la_carpeta_de_quan_es_deia_quire() {
        let d = tempfile::tempdir().unwrap();
        fs::create_dir_all(d.path().join(".quire/signatures")).unwrap();
        fs::write(d.path().join(".quire/signatures/s.json"), "{}").unwrap();
        Vault::new(d.path().to_path_buf()).unwrap();
        assert!(d.path().join(".inkfold/signatures/s.json").is_file());
        assert!(!d.path().join(".quire").exists());
    }

    #[test]
    fn rebutja_rutes_fora_de_la_biblioteca() {
        let (_d, v) = vault();
        assert!(resolve(&v.root, "../fora.md").is_err());
        assert!(resolve(&v.root, "/etc/passwd").is_err());
        assert!(resolve(&v.root, "a/../../b").is_err());
        assert!(resolve(&v.root, ".amagat/x.md").is_err());
        assert!(resolve(&v.root, "Assaigs/Elogi.md").is_ok());
    }

    #[test]
    fn crea_reanomena_mou_i_restaura() {
        let (_d, v) = vault();
        v.create_folder("", "Assaigs").unwrap();
        v.create_folder("", "Feina").unwrap();
        let a = v.create_doc("Assaigs", "Elogi: de la lentitud?", "hola").unwrap();
        assert_eq!(a, "Assaigs/Elogi- de la lentitud-.md");
        let b = v.create_doc("Assaigs", "Elogi: de la lentitud?", "x").unwrap();
        assert_eq!(b, "Assaigs/Elogi- de la lentitud- 2.md");
        let r = v.rename(&a, "Temps lent").unwrap();
        assert_eq!(r, "Assaigs/Temps lent.md");
        let m = v.move_to(&r, "Feina").unwrap();
        assert_eq!(m, "Feina/Temps lent.md");
        assert_eq!(v.read(&m).unwrap(), "hola");
        assert!(v.move_to("Feina", "Feina").is_err());
        let t = v.trash(&m).unwrap();
        assert!(t.starts_with(".inkfold/paperera/"));
        let back = v.restore(&t, &m).unwrap();
        assert_eq!(back, m);
        let tree = v.tree().unwrap();
        assert_eq!(tree.iter().map(|n| n.name.as_str()).collect::<Vec<_>>(), vec!["Assaigs", "Feina"]);
    }

    #[test]
    fn notes_rapides_fora_de_l_arbre() {
        let (_d, v) = vault();
        v.create_note("idea").unwrap();
        assert!(v.tree().unwrap().is_empty());
        assert_eq!(v.list_notes().unwrap().len(), 1);
    }

    #[test]
    fn escriptura_atomica_no_deixa_temporals() {
        let (_d, v) = vault();
        v.write("a.md", "u").unwrap();
        v.write("a.md", "dos").unwrap();
        assert_eq!(v.read("a.md").unwrap(), "dos");
        let n = fs::read_dir(&v.root).unwrap().filter(|e| e.as_ref().unwrap().file_name().to_string_lossy().contains("inkfold-tmp")).count();
        assert_eq!(n, 0);
    }
}
