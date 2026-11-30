//! Fitxers de la carpeta «Google Drive» de la biblioteca que es sincronitzen amb Drive: els documents
//! (`.md`), els Word i PowerPoint (`.docx`, `.pptx`) i tot el que hi ha a les carpetes `adjunts/` (les
//! imatges i signatures dels documents). Les pujades i baixades es fan aquí, en Rust, perquè les imatges
//! poden ser grans: es llegeixen i s'escriuen directament del disc (sense passar per la interfície en
//! base64) i es pugen per parts amb la pujada «reanudable» de Drive, que no té el límit de 5 MB.
//! L'MD5 de cada fitxer (el que dona Drive) es calcula aquí i es guarda a la memòria per mida i data
//! de modificació, perquè no calgui tornar a llegir cada imatge a cada sincronització.
use crate::assets::ASSETS_DIR;
use crate::vault::{err, rel_of, resolve, unique, Res, Vault, VaultError, TMP_SUFFIX};
use md5::{Digest, Md5};
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::SystemTime;

#[cfg(not(test))]
fn base() -> String {
    "https://www.googleapis.com".into()
}
#[cfg(test)]
thread_local!(static BASE: std::cell::RefCell<String> = std::cell::RefCell::new(String::new()));
#[cfg(test)]
fn base() -> String {
    BASE.with(|b| b.borrow().clone())
}

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct SyncFile {
    /// Ruta relativa a la carpeta sincronitzada, amb «/».
    pub path: String,
    pub md5: String,
    pub size: u64,
}

type Cache = Mutex<HashMap<PathBuf, (u64, SystemTime, String)>>;
fn cache() -> &'static Cache {
    static C: OnceLock<Cache> = OnceLock::new();
    C.get_or_init(Default::default)
}

fn md5_file(p: &Path) -> Res<String> {
    let mut f = fs::File::open(p)?;
    let mut h = Md5::new();
    let mut buf = vec![0u8; 1 << 16];
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Ok(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

fn md5_cached(p: &Path) -> Res<(String, u64)> {
    let meta = fs::metadata(p)?;
    let (size, mtime) = (meta.len(), meta.modified()?);
    if let Some((s, m, h)) = cache().lock().unwrap().get(p) {
        if *s == size && *m == mtime {
            return Ok((h.clone(), size));
        }
    }
    let h = md5_file(p)?;
    cache().lock().unwrap().insert(p.to_path_buf(), (size, mtime, h.clone()));
    Ok((h, size))
}

/// Quins fitxers es sincronitzen (ruta relativa a la carpeta). Mai els ocults ni els temporals.
pub fn is_synced(rel: &str) -> bool {
    let parts: Vec<&str> = rel.split('/').collect();
    if parts.iter().any(|s| s.is_empty() || s.starts_with('.') || s.ends_with(TMP_SUFFIX)) {
        return false;
    }
    let name = parts.last().unwrap().to_lowercase();
    let in_assets = parts.len() >= 2 && parts[parts.len() - 2] == ASSETS_DIR;
    in_assets || name.ends_with(".md") || name.ends_with(".docx") || name.ends_with(".pptx")
}

fn mime_of(name: &str) -> &'static str {
    let n = name.to_lowercase();
    let ext = n.rsplit('.').next().unwrap_or("");
    match ext {
        "md" => "text/markdown",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "avif" => "image/avif",
        "pdf" => "application/pdf",
        "docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "pptx" => "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        _ => "application/octet-stream",
    }
}

fn json_err(e: std::io::Error) -> VaultError {
    VaultError(e.to_string())
}

impl Vault {
    /// Els fitxers que es sincronitzen dins de `folder`, amb l'MD5.
    pub fn sync_list(&self, folder: &str) -> Res<Vec<SyncFile>> {
        let base = resolve(&self.root, folder)?;
        let mut out = vec![];
        if !base.is_dir() {
            return Ok(out);
        }
        for e in walkdir::WalkDir::new(&base).into_iter().filter_entry(|e| e.depth() == 0 || !e.file_name().to_string_lossy().starts_with('.')) {
            let e = e.map_err(|e| VaultError(e.to_string()))?;
            if !e.file_type().is_file() {
                continue;
            }
            let rel = rel_of(&base, e.path());
            if !is_synced(&rel) {
                continue;
            }
            // Un fitxer que desapareix mentre es llegeix (l'usuari l'acaba d'esborrar) no atura res.
            if let Ok((md5, size)) = md5_cached(e.path()) {
                out.push(SyncFile { path: rel, md5, size });
            }
        }
        out.sort_by(|a, b| a.path.cmp(&b.path));
        Ok(out)
    }

    /// Una ruta lliure al costat de `rel` amb el sufix donat: «foto (versió de Drive).png»,
    /// «foto (versió de Drive) 2.png»… Serveix per no trepitjar mai res quan hi ha conflicte.
    pub fn free_path(&self, rel: &str, suffix: &str) -> Res<String> {
        let p = resolve(&self.root, rel)?;
        let dir = p.parent().ok_or_else(|| VaultError("Ruta no vàlida".into()))?;
        let name = p.file_name().unwrap().to_string_lossy().into_owned();
        let (stem, ext) = match name.rfind('.') {
            Some(i) if i > 0 => (name[..i].to_string(), name[i..].to_string()),
            _ => (name.clone(), String::new()),
        };
        Ok(rel_of(&self.root, &unique(dir, &format!("{stem} {suffix}"), &ext)))
    }

    /// Puja el fitxer `rel` de la biblioteca a Drive: com a fitxer nou dins de `parent`, o com a versió nova
    /// del fitxer `id`. Torna l'MD5 que diu Drive i el comprova amb el del disc.
    pub fn drive_put(&self, token: &str, rel: &str, parent: Option<&str>, id: Option<&str>) -> Res<String> {
        let p = resolve(&self.root, rel)?;
        let bytes = fs::read(&p)?;
        let name = p.file_name().unwrap().to_string_lossy().into_owned();
        let mime = mime_of(&name);
        let (upload, api) = (format!("{}/upload/drive/v3/files", base()), format!("{}/drive/v3/files", base()));
        let auth = format!("Bearer {token}");
        // 1. S'obre la pujada (amb les metadades) i Drive torna l'adreça on enviar el contingut.
        let start = match id {
            Some(id) => ureq::request("PATCH", &format!("{upload}/{id}?uploadType=resumable&fields=id,md5Checksum"))
                .set("Authorization", &auth)
                .set("X-Upload-Content-Type", mime)
                .send_json(serde_json::json!({})),
            None => {
                let Some(parent) = parent else { return err("Falta la carpeta de Drive") };
                ureq::post(&format!("{upload}?uploadType=resumable&fields=id,md5Checksum"))
                    .set("Authorization", &auth)
                    .set("X-Upload-Content-Type", mime)
                    .send_json(serde_json::json!({ "name": name, "parents": [parent], "mimeType": mime }))
            }
        }
        .map_err(|e| VaultError(crate::drive::http_err(e)))?;
        let Some(loc) = start.header("Location").map(str::to_string) else { return err("Google Drive no ha obert la pujada") };
        // 2. El contingut.
        let r: serde_json::Value = ureq::put(&loc)
            .set("Content-Type", mime)
            .send_bytes(&bytes)
            .map_err(|e| VaultError(crate::drive::http_err(e)))?
            .into_json()
            .map_err(json_err)?;
        let mut got = r["md5Checksum"].as_str().unwrap_or_default().to_string();
        if got.is_empty() {
            // Si la resposta no el porta, es demana a part.
            let fid = r["id"].as_str().or(id).unwrap_or_default();
            let m: serde_json::Value = ureq::get(&format!("{api}/{fid}?fields=md5Checksum"))
                .set("Authorization", &auth)
                .call()
                .map_err(|e| VaultError(crate::drive::http_err(e)))?
                .into_json()
                .map_err(json_err)?;
            got = m["md5Checksum"].as_str().unwrap_or_default().to_string();
        }
        let mut h = Md5::new();
        h.update(&bytes);
        let want: String = h.finalize().iter().map(|b| format!("{b:02x}")).collect();
        if got != want {
            return err("La còpia a Google Drive no coincideix amb el fitxer. Es tornarà a provar.");
        }
        Ok(got)
    }

    /// Baixa el fitxer `id` de Drive a `rel` (escriptura atòmica: o el fitxer sencer o res). Torna l'MD5.
    /// `expect`: l'MD5 que tenia el fitxer local quan es va decidir baixar-lo (buit si no existia). Si mentrestant
    /// ha canviat (l'usuari hi ha escrit), no es trepitja: torna error i es mirarà a la propera sincronització.
    pub fn drive_get(&self, token: &str, id: &str, rel: &str, expect: Option<&str>) -> Res<String> {
        let p = resolve(&self.root, rel)?;
        let r = ureq::get(&format!("{}/drive/v3/files/{id}?alt=media", base()))
            .set("Authorization", &format!("Bearer {token}"))
            .call()
            .map_err(|e| VaultError(crate::drive::http_err(e)))?;
        let mut bytes = vec![];
        r.into_reader().read_to_end(&mut bytes)?;
        let dir = p.parent().ok_or_else(|| VaultError("Ruta no vàlida".into()))?;
        fs::create_dir_all(dir)?;
        let tmp = dir.join(format!(".{}{}", p.file_name().unwrap().to_string_lossy(), TMP_SUFFIX));
        {
            let mut f = fs::File::create(&tmp)?;
            f.write_all(&bytes)?;
            f.sync_all()?;
        }
        if let Some(want) = expect {
            let now = if p.exists() { md5_file(&p)? } else { String::new() };
            if now != want {
                let _ = fs::remove_file(&tmp);
                return err("El fitxer ha canviat mentre se sincronitzava");
            }
        }
        self.recent.mark(&p);
        fs::rename(&tmp, &p)?;
        let mut h = Md5::new();
        h.update(&bytes);
        Ok(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quins_fitxers() {
        assert!(is_synced("Doc.md"));
        assert!(is_synced("A/Doc.MD"));
        assert!(is_synced("A/adjunts/foto.png"));
        assert!(is_synced("adjunts/qualsevol.bin"));
        assert!(is_synced("A/Treball.docx"));
        assert!(!is_synced("A/foto.png"), "una imatge fora d'adjunts no és de cap document");
        assert!(!is_synced(".inkfold/drive.json"));
        assert!(!is_synced("A/adjunts/.foto.png.tmp"));
        assert!(!is_synced("A/.ocult/Doc.md"));
    }

    #[test]
    fn llista_i_ruta_lliure() {
        let dir = tempfile::tempdir().unwrap();
        let v = Vault::new(dir.path().to_path_buf()).unwrap();
        fs::create_dir_all(dir.path().join("Google Drive/A/adjunts")).unwrap();
        fs::write(dir.path().join("Google Drive/A/Doc.md"), "hola").unwrap();
        fs::write(dir.path().join("Google Drive/A/adjunts/f.png"), [1u8, 2, 3]).unwrap();
        fs::write(dir.path().join("Google Drive/A/solta.png"), [1u8]).unwrap();
        let l = v.sync_list("Google Drive").unwrap();
        let paths: Vec<_> = l.iter().map(|f| f.path.as_str()).collect();
        assert_eq!(paths, vec!["A/Doc.md", "A/adjunts/f.png"]);
        assert_eq!(l[0].md5, "4d186321c1a7f0f354b297e8914ab240", "MD5 de «hola»");
        assert_eq!(v.sync_list("No hi és").unwrap(), vec![]);
        let a = v.free_path("Google Drive/A/adjunts/f.png", "(versió de Drive)").unwrap();
        assert_eq!(a, "Google Drive/A/adjunts/f (versió de Drive).png");
        fs::write(dir.path().join(&a), [9u8]).unwrap();
        let b = v.free_path("Google Drive/A/adjunts/f.png", "(versió de Drive)").unwrap();
        assert_eq!(b, "Google Drive/A/adjunts/f (versió de Drive) 2.png", "no trepitja la còpia anterior");
    }

    /// Servidor HTTP mínim: respon les peticions en ordre amb les respostes donades i en torna les línies.
    fn mock(responses: Vec<String>) -> (String, std::thread::JoinHandle<Vec<String>>) {
        use std::io::{BufRead, BufReader};
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = format!("http://{}", l.local_addr().unwrap());
        let a2 = addr.clone();
        let th = std::thread::spawn(move || {
            let mut seen = vec![];
            for resp in responses {
                let (mut s, _) = l.accept().unwrap();
                let mut r = BufReader::new(s.try_clone().unwrap());
                let mut line = String::new();
                r.read_line(&mut line).unwrap();
                let mut len = 0;
                loop {
                    let mut hl = String::new();
                    r.read_line(&mut hl).unwrap();
                    if hl.trim().is_empty() { break; }
                    if let Some(v) = hl.to_lowercase().strip_prefix("content-length:") { len = v.trim().parse().unwrap(); }
                }
                let mut body = vec![0u8; len];
                r.read_exact(&mut body).unwrap();
                seen.push(format!("{} {}", line.trim(), String::from_utf8_lossy(&body)));
                let resp = resp.replace("{addr}", &a2);
                let (head, b) = resp.split_once("\n\n").unwrap_or((&resp, ""));
                write!(s, "HTTP/1.1 {head}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{b}", b.len()).unwrap();
            }
            seen
        });
        (addr, th)
    }

    #[test]
    fn puja_per_parts_i_baixa_sense_trepitjar() {
        let dir = tempfile::tempdir().unwrap();
        let v = Vault::new(dir.path().to_path_buf()).unwrap();
        fs::create_dir_all(dir.path().join("G/adjunts")).unwrap();
        fs::write(dir.path().join("G/adjunts/f.png"), b"hola").unwrap();
        let md5 = "4d186321c1a7f0f354b297e8914ab240";
        // Fitxer nou: s'obre la pujada i s'envia el contingut.
        let (addr, th) = mock(vec![
            "200 OK\r\nLocation: {addr}/sessio\n\n".into(),
            format!("200 OK\r\nContent-Type: application/json\n\n{{\"id\":\"F1\",\"md5Checksum\":\"{md5}\"}}"),
        ]);
        BASE.with(|b| *b.borrow_mut() = addr);
        assert_eq!(v.drive_put("tok", "G/adjunts/f.png", Some("P"), None).unwrap(), md5);
        let seen = th.join().unwrap();
        assert!(seen[0].starts_with("POST /upload/drive/v3/files?uploadType=resumable"), "{seen:?}");
        assert!(seen[0].contains("\"parents\":[\"P\"]") && seen[0].contains("image/png"), "{seen:?}");
        assert!(seen[1].starts_with("PUT /sessio") && seen[1].ends_with("hola"), "{seen:?}");

        // Si Drive diu un altre MD5, no es dona per pujat.
        let (addr, th) = mock(vec![
            "200 OK\r\nLocation: {addr}/s\n\n".into(),
            "200 OK\r\nContent-Type: application/json\n\n{\"id\":\"F1\",\"md5Checksum\":\"dolent\"}".into(),
        ]);
        BASE.with(|b| *b.borrow_mut() = addr);
        assert!(v.drive_put("tok", "G/adjunts/f.png", None, Some("F1")).is_err());
        assert!(th.join().unwrap()[0].starts_with("PATCH /upload/drive/v3/files/F1?uploadType=resumable"));

        // Baixada: si el fitxer local és el que s'esperava, es reemplaça.
        let (addr, th) = mock(vec!["200 OK\n\nnou".into(), "200 OK\n\nnou".into()]);
        BASE.with(|b| *b.borrow_mut() = addr);
        v.drive_get("tok", "F1", "G/adjunts/f.png", Some(md5)).unwrap();
        assert_eq!(fs::read(dir.path().join("G/adjunts/f.png")).unwrap(), b"nou");
        // Si ha canviat (ara és «nou», no «hola»), no es trepitja.
        assert!(v.drive_get("tok", "F1", "G/adjunts/f.png", Some(md5)).is_err());
        assert_eq!(fs::read(dir.path().join("G/adjunts/f.png")).unwrap(), b"nou");
        th.join().unwrap();
        assert!(!dir.path().join("G/adjunts/.f.png.inkfold-tmp").exists(), "no queda cap temporal");
    }
}
