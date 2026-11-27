//! Imatges i signatures.
//!
//! Les imatges d'un document es copien a la carpeta `adjunts/` que hi ha al costat del document,
//! i el Markdown hi apunta amb una ruta relativa (`![Foto](adjunts/foto.png)`). Així, si obres la
//! carpeta amb un altre editor (Obsidian, VS Code…) les imatges hi surten i no es perd res.
//!
//! Les signatures desades per reutilitzar-les van a `.inkfold/signatures/`. És només la llista de
//! «Signatures desades»: cada document en porta la seva còpia a `adjunts/`.

use crate::vault::{rel_of, resolve, safe_name, unique, Res, Vault, VaultError, APP_DIR};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Component, Path, PathBuf};

pub const ASSETS_DIR: &str = "adjunts";
const SIG_DIR: &str = "signatures";
const MAX_BYTES: u64 = 30 * 1024 * 1024;
const IMAGE_EXT: [&str; 7] = ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif"];

fn err<T>(m: impl Into<String>) -> Res<T> {
    Err(VaultError(m.into()))
}

fn mime(ext: &str) -> &'static str {
    match ext {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "avif" => "image/avif",
        _ => "application/octet-stream",
    }
}

fn ext_of(p: &Path) -> String {
    p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase()
}

/// Ruta d'una imatge escrita al Markdown, relativa al document. Admet `..` mentre no surti de la biblioteca.
pub fn resolve_from_doc(root: &Path, doc: &str, src: &str) -> Res<PathBuf> {
    if src.starts_with('/') || src.contains('\\') || src.contains(':') {
        return err("Ruta d'imatge no vàlida");
    }
    let src = percent_decode(src);
    let mut parts: Vec<String> = doc.split('/').filter(|s| !s.is_empty()).map(String::from).collect();
    parts.pop(); // el nom del document
    for c in Path::new(&src).components() {
        match c {
            Component::Normal(s) => parts.push(s.to_string_lossy().into_owned()),
            Component::CurDir => {}
            Component::ParentDir => {
                if parts.pop().is_none() {
                    return err("La imatge és fora de la biblioteca");
                }
            }
            _ => return err("Ruta d'imatge no vàlida"),
        }
    }
    resolve(root, &parts.join("/"))
}

/// Els espais i accents d'una ruta Markdown poden venir codificats (`%20`).
fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8(out).unwrap_or_else(|_| s.to_string())
}

/// Ruta relativa del fitxer `abs` vista des de la carpeta del document `doc`.
fn rel_from_doc(root: &Path, doc: &str, abs: &Path) -> String {
    let doc_dir: Vec<&str> = {
        let mut v: Vec<&str> = doc.split('/').filter(|s| !s.is_empty()).collect();
        v.pop();
        v
    };
    let target = rel_of(root, abs);
    let t: Vec<&str> = target.split('/').collect();
    let common = doc_dir.iter().zip(t.iter()).take_while(|(a, b)| a == b).count();
    let mut out: Vec<String> = vec!["..".into(); doc_dir.len() - common];
    out.extend(t[common..].iter().map(|s| s.to_string()));
    out.join("/")
}

/// Rutes d'imatge d'un text Markdown: `![...](ruta ...)`. Torna el tros exacte de la ruta (posicions en bytes).
pub fn image_refs(md: &str) -> Vec<(usize, usize, String)> {
    let b = md.as_bytes();
    let mut out = vec![];
    let mut i = 0;
    while let Some(k) = md[i..].find("![") {
        let start = i + k;
        i = start + 2;
        // Fins al «](», sense salts de línia pel mig.
        let Some(close) = md[i..].find("](") else { break };
        if md[i..i + close].contains('\n') {
            continue;
        }
        let mut p = i + close + 2;
        while p < b.len() && b[p] == b' ' {
            p += 1;
        }
        let (s, e, raw) = if p < b.len() && b[p] == b'<' {
            let Some(end) = md[p..].find('>') else { continue };
            (p, p + end + 1, md[p + 1..p + end].to_string())
        } else {
            let mut q = p;
            while q < b.len() && !matches!(b[q], b' ' | b')' | b'\n' | b'\t') {
                q += 1;
            }
            (p, q, md[p..q].to_string())
        };
        if !raw.is_empty() {
            out.push((s, e, raw));
        }
        i = e.max(i);
    }
    out
}

/// Com fa la interfície: només es codifiquen els espais i els parèntesis.
fn md_src(s: &str) -> String {
    s.replace(' ', "%20").replace('(', "%28").replace(')', "%29")
}

fn is_external(src: &str) -> bool {
    src.contains(':') || src.starts_with('/') || src.starts_with('#')
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct SavedSignature {
    pub id: String,
    pub name: String,
    pub role: String,
    pub place: String,
    /// La imatge com a URL de dades, per mostrar-la a la llista sense més crides.
    #[serde(default, skip_deserializing)]
    pub data: String,
}

impl Vault {
    fn assets_dir_for(&self, doc: &str) -> Res<PathBuf> {
        let docp = resolve(&self.root, doc)?;
        let dir = docp.parent().ok_or_else(|| VaultError("Ruta no vàlida".into()))?.join(ASSETS_DIR);
        fs::create_dir_all(&dir)?;
        Ok(dir)
    }

    /// Copia una imatge triada al diàleg d'obrir dins de `adjunts/`. Torna la ruta per al Markdown.
    pub fn import_asset(&self, doc: &str, src: &str) -> Res<String> {
        let sp = PathBuf::from(src);
        if !sp.is_absolute() || !sp.is_file() {
            return err("No s'ha trobat la imatge");
        }
        let ext = ext_of(&sp);
        if !IMAGE_EXT.contains(&ext.as_str()) {
            return err("Aquest format d'imatge no es pot fer servir (prova PNG, JPG, GIF, WebP o SVG)");
        }
        if fs::metadata(&sp)?.len() > MAX_BYTES {
            return err("La imatge és massa gran (més de 30 MB)");
        }
        let dir = self.assets_dir_for(doc)?;
        let stem = safe_name(&sp.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default());
        let dest = unique(&dir, &stem, &format!(".{ext}"));
        fs::copy(&sp, &dest)?;
        self.recent.mark(&dest);
        Ok(rel_from_doc(&self.root, doc, &dest))
    }

    /// Desa una imatge que arriba com a dades (enganxada, arrossegada o una signatura dibuixada).
    pub fn save_asset(&self, doc: &str, name: &str, b64: &str) -> Res<String> {
        let bytes = B64.decode(b64.trim()).map_err(|_| VaultError("Les dades de la imatge no són vàlides".into()))?;
        if bytes.len() as u64 > MAX_BYTES {
            return err("La imatge és massa gran (més de 30 MB)");
        }
        let np = Path::new(name);
        let ext = ext_of(np);
        if !IMAGE_EXT.contains(&ext.as_str()) {
            return err("Aquest format d'imatge no es pot fer servir");
        }
        let dir = self.assets_dir_for(doc)?;
        let stem = safe_name(&np.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "imatge".into()));
        let dest = unique(&dir, &stem, &format!(".{ext}"));
        fs::write(&dest, bytes)?;
        self.recent.mark(&dest);
        Ok(rel_from_doc(&self.root, doc, &dest))
    }

    /// Llegeix una imatge del document i la torna com a URL de dades, per mostrar-la i per exportar-la.
    pub fn read_asset(&self, doc: &str, src: &str) -> Res<String> {
        let p = resolve_from_doc(&self.root, doc, src)?;
        let ext = ext_of(&p);
        if !IMAGE_EXT.contains(&ext.as_str()) {
            return err("No és una imatge");
        }
        if !p.is_file() {
            return err("No s'ha trobat la imatge");
        }
        if fs::metadata(&p)?.len() > MAX_BYTES {
            return err("La imatge és massa gran");
        }
        Ok(format!("data:{};base64,{}", mime(&ext), B64.encode(fs::read(&p)?)))
    }

    /// Després de moure un document a una altra carpeta: les imatges que eren al seu `adjunts/` el
    /// segueixen (es copien al nou `adjunts/` i s'esborren de l'antic si cap altre document de la
    /// carpeta les fa servir), i la resta de rutes relatives es reescriuen perquè continuïn funcionant.
    pub fn relink_after_move(&self, old_doc: &str, new_doc: &str) -> Res<bool> {
        let content = self.read(new_doc)?;
        let refs = image_refs(&content);
        if refs.is_empty() {
            return Ok(false);
        }
        let old_dir = resolve(&self.root, old_doc)?.parent().map(Path::to_path_buf).unwrap_or_else(|| self.root.clone());
        let old_assets = old_dir.join(ASSETS_DIR);
        let mut moved: std::collections::HashMap<PathBuf, PathBuf> = Default::default();
        let mut out = String::with_capacity(content.len());
        let mut last = 0;
        let mut changed = false;
        for (s, e, raw) in refs {
            if is_external(&raw) {
                continue;
            }
            let Ok(abs) = resolve_from_doc(&self.root, old_doc, &raw) else { continue };
            if !abs.is_file() {
                continue;
            }
            let target = if abs.parent() == Some(old_assets.as_path()) {
                if let Some(t) = moved.get(&abs) {
                    t.clone()
                } else {
                    let dir = self.assets_dir_for(new_doc)?;
                    let stem = abs.file_stem().map(|x| x.to_string_lossy().into_owned()).unwrap_or_default();
                    let dest = unique(&dir, &stem, &format!(".{}", ext_of(&abs)));
                    fs::copy(&abs, &dest)?;
                    self.recent.mark(&dest);
                    moved.insert(abs.clone(), dest.clone());
                    dest
                }
            } else {
                abs
            };
            out.push_str(&content[last..s]);
            out.push_str(&md_src(&rel_from_doc(&self.root, new_doc, &target)));
            last = e;
            changed = true;
        }
        if !changed {
            return Ok(false);
        }
        out.push_str(&content[last..]);
        self.write(new_doc, &out)?;
        // Les còpies antigues s'esborren si cap altre document de la carpeta d'abans les fa servir.
        let others: Vec<(String, String)> = fs::read_dir(&old_dir)?
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_file() && ext_of(p) == "md")
            .filter_map(|p| fs::read_to_string(&p).ok().map(|c| (rel_of(&self.root, &p), c)))
            .collect();
        for old in moved.keys() {
            let used = others.iter().any(|(doc, c)| image_refs(c).iter().any(|(_, _, r)| resolve_from_doc(&self.root, doc, r).ok().as_deref() == Some(old.as_path())));
            if !used {
                self.recent.mark(old);
                let _ = fs::remove_file(old);
            }
        }
        if fs::read_dir(&old_assets).map(|mut d| d.next().is_none()).unwrap_or(false) {
            let _ = fs::remove_dir(&old_assets);
        }
        Ok(true)
    }

    fn sig_dir(&self) -> Res<PathBuf> {
        let d = self.root.join(APP_DIR).join(SIG_DIR);
        fs::create_dir_all(&d)?;
        Ok(d)
    }

    pub fn list_signatures(&self) -> Res<Vec<SavedSignature>> {
        let d = self.sig_dir()?;
        let mut out = vec![];
        for e in fs::read_dir(&d)? {
            let p = e?.path();
            if ext_of(&p) != "json" {
                continue;
            }
            let Ok(mut s) = serde_json::from_str::<SavedSignature>(&fs::read_to_string(&p).unwrap_or_default()) else { continue };
            let img = d.join(format!("{}.png", s.id));
            let Ok(bytes) = fs::read(&img) else { continue };
            s.data = format!("data:image/png;base64,{}", B64.encode(bytes));
            out.push(s);
        }
        out.sort_by(|a, b| b.id.cmp(&a.id));
        Ok(out)
    }

    /// Desa una signatura (PNG en base64) a la llista de signatures desades.
    pub fn save_signature(&self, name: &str, role: &str, place: &str, png_b64: &str) -> Res<SavedSignature> {
        let bytes = B64.decode(png_b64.trim()).map_err(|_| VaultError("La signatura no és vàlida".into()))?;
        if bytes.len() > 4 * 1024 * 1024 || !bytes.starts_with(&[0x89, b'P', b'N', b'G']) {
            return err("La signatura ha de ser una imatge PNG de menys de 4 MB");
        }
        let d = self.sig_dir()?;
        let id = format!("sig-{}", chrono::Local::now().format("%Y%m%d%H%M%S%3f"));
        fs::write(d.join(format!("{id}.png")), &bytes)?;
        let s = SavedSignature { id: id.clone(), name: name.trim().into(), role: role.trim().into(), place: place.trim().into(), data: String::new() };
        fs::write(d.join(format!("{id}.json")), serde_json::to_string_pretty(&s).unwrap_or_default())?;
        Ok(SavedSignature { data: format!("data:image/png;base64,{}", B64.encode(bytes)), ..s })
    }

    pub fn delete_signature(&self, id: &str) -> Res<()> {
        if !id.starts_with("sig-") || !id[4..].chars().all(|c| c.is_ascii_digit()) {
            return err("Signatura no vàlida");
        }
        let d = self.sig_dir()?;
        let _ = fs::remove_file(d.join(format!("{id}.png")));
        let _ = fs::remove_file(d.join(format!("{id}.json")));
        Ok(())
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
    const PNG: &[u8] = &[0x89, b'P', b'N', b'G', 13, 10, 26, 10, 0, 0];

    #[test]
    fn importa_i_llegeix_imatges_al_costat_del_document() {
        let (_d, v) = vault();
        v.create_folder("", "Feina").unwrap();
        let doc = v.create_doc("Feina", "Informe", "x").unwrap();
        let src = std::env::temp_dir().join(format!("foto-{}.png", std::process::id()));
        fs::write(&src, PNG).unwrap();
        let a = v.import_asset(&doc, src.to_str().unwrap()).unwrap();
        assert!(a.starts_with("adjunts/foto-"), "{a}");
        let b = v.import_asset(&doc, src.to_str().unwrap()).unwrap();
        assert_ne!(a, b, "no ha de sobreescriure una imatge amb el mateix nom");
        assert!(v.read_asset(&doc, &a).unwrap().starts_with("data:image/png;base64,"));
        let _ = fs::remove_file(src);
    }

    #[test]
    fn desa_dades_i_rebutja_rutes_de_fora() {
        let (_d, v) = vault();
        let doc = v.create_doc("", "Carta", "x").unwrap();
        let a = v.save_asset(&doc, "enganxada.png", &B64.encode(PNG)).unwrap();
        assert_eq!(a, "adjunts/enganxada.png");
        assert!(v.read_asset(&doc, "adjunts/enganxada.png").is_ok());
        assert!(v.read_asset(&doc, "../../fora.png").is_err());
        assert!(v.read_asset(&doc, "/etc/x.png").is_err());
        assert!(v.read_asset(&doc, "C:/x.png").is_err());
        assert!(v.read_asset(&doc, "Carta.md").is_err(), "només imatges");
        assert!(v.save_asset(&doc, "x.exe", &B64.encode(PNG)).is_err());
    }

    #[test]
    fn rutes_relatives_entre_carpetes() {
        let (_d, v) = vault();
        v.create_folder("", "A").unwrap();
        v.create_folder("", "B").unwrap();
        let doc = v.create_doc("A", "Doc", "x").unwrap();
        let other = v.create_doc("B", "Altre", "x").unwrap();
        let a = v.save_asset(&other, "logo.png", &B64.encode(PNG)).unwrap();
        assert_eq!(a, "adjunts/logo.png");
        assert!(v.read_asset(&doc, "../B/adjunts/logo.png").is_ok());
        assert!(v.read_asset(&doc, "../B/adjunts/logo%2Epng").is_ok(), "accepta rutes codificades");
    }

    #[test]
    fn troba_les_rutes_d_imatge() {
        let md = "Text ![a](adjunts/x.png) i ![b](<adjunts/y z.png> \"50%\") i ![c](https://web/i.png)\n[no](enllac.md)";
        let r: Vec<String> = image_refs(md).into_iter().map(|x| x.2).collect();
        assert_eq!(r, vec!["adjunts/x.png", "adjunts/y z.png", "https://web/i.png"]);
    }

    #[test]
    fn les_imatges_segueixen_el_document_quan_es_mou() {
        let (_d, v) = vault();
        v.create_folder("", "A").unwrap();
        v.create_folder("", "B").unwrap();
        let doc = v.create_doc("A", "Informe", "x").unwrap();
        let other = v.create_doc("A", "Altre", "x").unwrap();
        let foto = v.save_asset(&doc, "foto nova.png", &B64.encode(PNG)).unwrap();
        let logo = v.save_asset(&doc, "logo.png", &B64.encode(PNG)).unwrap();
        v.write(&doc, &format!("![F](adjunts/foto%20nova.png \"50% · dreta\")\n\n::: signature name=\"X\"\n![Signatura]({logo})\n:::\n\n![web](https://e.cat/a.png)\n")).unwrap();
        // L'altre document de la carpeta també fa servir el logo: no s'ha d'esborrar d'A.
        v.write(&other, &format!("![L]({logo})")).unwrap();
        let moved = v.move_to(&doc, "B").unwrap();
        assert_eq!(moved, "B/Informe.md");
        let c = v.read(&moved).unwrap();
        assert!(c.contains("![F](adjunts/foto%20nova.png \"50% · dreta\")"), "{c}");
        assert!(c.contains("![Signatura](adjunts/logo.png)"), "{c}");
        assert!(c.contains("https://e.cat/a.png"));
        assert!(v.read_asset(&moved, "adjunts/foto nova.png").is_ok());
        assert!(v.read_asset(&moved, "adjunts/logo.png").is_ok());
        assert!(v.read_asset(&other, "adjunts/logo.png").is_ok(), "el logo es queda a A perquè l'altre el fa servir");
        assert!(v.read_asset(&other, &foto).is_err(), "la foto ja no és a A");
    }

    #[test]
    fn la_paperera_s_emporta_les_imatges_i_les_torna() {
        let (_d, v) = vault();
        v.create_folder("", "A").unwrap();
        let doc = v.create_doc("A", "Informe", "x").unwrap();
        v.save_asset(&doc, "foto.png", &B64.encode(PNG)).unwrap();
        v.write(&doc, "![F](adjunts/foto.png)\n").unwrap();
        let t = v.trash(&doc).unwrap();
        assert!(!v.root.join("A/adjunts/foto.png").exists(), "no queda òrfena");
        assert!(v.read_asset(&t, "adjunts/foto.png").is_ok(), "és a la paperera amb el document");
        let back = v.restore(&t, &doc).unwrap();
        assert_eq!(back, doc);
        assert!(v.read_asset(&back, "adjunts/foto.png").is_ok(), "torna amb el document");
        assert!(v.read(&back).unwrap().contains("![F](adjunts/foto.png)"));
    }

    #[test]
    fn imatges_d_una_altra_carpeta_es_reescriuen() {
        let (_d, v) = vault();
        for f in ["A", "B", "C"] {
            v.create_folder("", f).unwrap();
        }
        let shared = v.create_doc("C", "Logos", "x").unwrap();
        v.save_asset(&shared, "logo.png", &B64.encode(PNG)).unwrap();
        let doc = v.create_doc("A", "Doc", "![L](../C/adjunts/logo.png)").unwrap();
        let moved = v.move_to(&doc, "B").unwrap();
        assert_eq!(v.read(&moved).unwrap(), "![L](../C/adjunts/logo.png)");
        let top = v.move_to(&moved, "").unwrap();
        assert_eq!(v.read(&top).unwrap(), "![L](C/adjunts/logo.png)");
    }

    #[test]
    fn signatures_desades() {
        let (_d, v) = vault();
        let s = v.save_signature("Laia Ferrer", "Responsable", "Barcelona", &B64.encode(PNG)).unwrap();
        assert!(s.data.starts_with("data:image/png"));
        let l = v.list_signatures().unwrap();
        assert_eq!(l.len(), 1);
        assert_eq!(l[0].name, "Laia Ferrer");
        assert!(v.save_signature("x", "", "", &B64.encode(b"no png")).is_err());
        v.delete_signature(&s.id).unwrap();
        assert!(v.list_signatures().unwrap().is_empty());
        assert!(v.delete_signature("../../x").is_err());
    }
}
