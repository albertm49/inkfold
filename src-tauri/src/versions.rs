//! Historial de versions d'un document. Cada versió és una còpia sencera del fitxer a
//! `.inkfold/versions/<ruta del document>/AAAAMMDD-HHMMSS[__nom].md`. Còpies senceres i no
//! diferències: són llegibles amb qualsevol editor i una de malmesa no afecta les altres.
//! Les automàtiques es limiten a les `MAX_AUTO` més recents; les que tenen nom no s'esborren mai soles.
//! Si el document es mou o es reanomena, el seu historial el segueix (`move_versions`).

use crate::vault::{err, resolve, safe_name, Res, Vault, APP_DIR};
use serde::Serialize;
use std::fs;
use std::path::PathBuf;

const DIR: &str = "versions";
const MAX_AUTO: usize = 40;

#[derive(Serialize, Debug)]
pub struct Version {
    pub id: String,
    /// `AAAA-MM-DDTHH:MM:SS`, hora local de qui la va desar.
    pub ts: String,
    pub name: String,
    pub auto: bool,
    pub size: u64,
}

fn valid_id(id: &str) -> bool {
    id.ends_with(".md") && !id.contains('/') && !id.contains('\\') && !id.starts_with('.') && id.len() < 200
}

/// `2026-11-27T15:30:05` → `20261127-153005`.
fn stamp(ts: &str) -> Option<String> {
    let d: String = ts.chars().filter(|c| c.is_ascii_digit()).collect();
    (d.len() >= 14).then(|| format!("{}-{}", &d[..8], &d[8..14]))
}

fn parse_id(id: &str) -> Option<(String, String)> {
    let stem = id.strip_suffix(".md")?;
    let (st, name) = match stem.split_once("__") {
        Some((a, b)) => (a, b.to_string()),
        None => (stem, String::new()),
    };
    let base = st.split('-').take(2).collect::<Vec<_>>().join("");
    if base.len() < 14 || !base.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let ts = format!("{}-{}-{}T{}:{}:{}", &base[..4], &base[4..6], &base[6..8], &base[8..10], &base[10..12], &base[12..14]);
    Some((ts, name))
}

impl Vault {
    fn versions_dir(&self, doc: &str) -> Res<PathBuf> {
        let rel = doc.trim_matches('/');
        // La ruta del document ha de ser vàlida dins de la biblioteca.
        resolve(&self.root, rel)?;
        if rel.is_empty() || rel.starts_with(APP_DIR) {
            return err("Document no vàlid");
        }
        Ok(self.root.join(APP_DIR).join(DIR).join(rel))
    }

    pub fn list_versions(&self, doc: &str) -> Res<Vec<Version>> {
        let dir = self.versions_dir(doc)?;
        let mut out = vec![];
        if let Ok(rd) = fs::read_dir(&dir) {
            for e in rd.flatten() {
                let id = e.file_name().to_string_lossy().into_owned();
                if !valid_id(&id) {
                    continue;
                }
                if let Some((ts, name)) = parse_id(&id) {
                    let size = e.metadata().map(|m| m.len()).unwrap_or(0);
                    out.push(Version { auto: name.is_empty(), id, ts, name, size });
                }
            }
        }
        out.sort_by(|a, b| b.id.cmp(&a.id));
        Ok(out)
    }

    /// Desa una versió. Torna `None` si el contingut és igual que el de la darrera (no se'n fa cap de nova).
    pub fn save_version(&self, doc: &str, content: &str, name: &str, ts: &str) -> Res<Option<Version>> {
        let dir = self.versions_dir(doc)?;
        let st = match stamp(ts) {
            Some(s) => s,
            None => return err("Data no vàlida"),
        };
        let name = name.trim();
        let list = self.list_versions(doc)?;
        if name.is_empty() {
            if let Some(last) = list.first() {
                if fs::read_to_string(dir.join(&last.id)).map(|c| c == content).unwrap_or(false) {
                    return Ok(None);
                }
            }
        }
        fs::create_dir_all(&dir)?;
        let clean = if name.is_empty() { String::new() } else { format!("__{}", safe_name(name)) };
        let mut id = format!("{st}{clean}.md");
        let mut n = 2;
        while dir.join(&id).exists() {
            id = format!("{st}-{n}{clean}.md");
            n += 1;
        }
        fs::write(dir.join(&id), content)?;
        // Les automàtiques més antigues se'n van.
        let autos: Vec<_> = self.list_versions(doc)?.into_iter().filter(|v| v.auto).collect();
        for v in autos.iter().skip(MAX_AUTO) {
            let _ = fs::remove_file(dir.join(&v.id));
        }
        let (ts, name) = parse_id(&id).unwrap_or_default();
        Ok(Some(Version { auto: name.is_empty(), size: content.len() as u64, id, ts, name }))
    }

    pub fn read_version(&self, doc: &str, id: &str) -> Res<String> {
        if !valid_id(id) {
            return err("Versió no vàlida");
        }
        Ok(fs::read_to_string(self.versions_dir(doc)?.join(id))?)
    }

    pub fn delete_version(&self, doc: &str, id: &str) -> Res<()> {
        if !valid_id(id) {
            return err("Versió no vàlida");
        }
        Ok(fs::remove_file(self.versions_dir(doc)?.join(id))?)
    }

    /// Un document (o una carpeta) ha canviat de lloc: el seu historial el segueix.
    pub fn move_versions(&self, old_rel: &str, new_rel: &str) {
        let base = self.root.join(APP_DIR).join(DIR);
        let from = base.join(old_rel.trim_matches('/'));
        let to = base.join(new_rel.trim_matches('/'));
        if from == to || !from.exists() || to.exists() {
            return;
        }
        if let Some(p) = to.parent() {
            let _ = fs::create_dir_all(p);
        }
        let _ = fs::rename(&from, &to);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn desa_llista_i_segueix_el_document() {
        let d = tempfile::tempdir().unwrap();
        let v = Vault::new(d.path().to_path_buf()).unwrap();
        fs::create_dir_all(d.path().join("A")).unwrap();
        v.write("A/doc.md", "u").unwrap();
        assert!(v.save_version("A/doc.md", "u", "", "2026-11-27T10:00:00").unwrap().is_some());
        // Igual que la darrera: no se'n fa cap.
        assert!(v.save_version("A/doc.md", "u", "", "2026-11-27T10:05:00").unwrap().is_none());
        let named = v.save_version("A/doc.md", "u", "Abans de l'entrega", "2026-11-27T10:06:00").unwrap().unwrap();
        assert_eq!(named.name, "Abans de l'entrega");
        let l = v.list_versions("A/doc.md").unwrap();
        assert_eq!(l.len(), 2);
        assert_eq!(l[0].ts, "2026-11-27T10:06:00");
        assert_eq!(v.read_version("A/doc.md", &l[1].id).unwrap(), "u");
        assert!(v.read_version("A/doc.md", "../../x.md").is_err());
        let nr = v.rename("A/doc.md", "nou").unwrap();
        assert_eq!(v.list_versions(&nr).unwrap().len(), 2);
    }
}
