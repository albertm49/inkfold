//! «Obre des de Google Drive»: el selector de fitxers de Google (Google Picker), amb el permís limitat
//! `drive.file`. Quire Notes no pot veure el Drive de l'usuari; és l'usuari qui tria els fitxers al selector
//! (també els que li han compartit) i, només d'aquests, Google dona permís a l'app.
//!
//! El selector s'obre al navegador del sistema, en una pàgina que serveix Quire Notes en un port local
//! (com l'inici de sessió): dins de la finestra de l'app no funcionaria, perquè Google només l'accepta en
//! pàgines web normals. La pàgina torna els fitxers triats al mateix port; Rust els baixa a una carpeta
//! temporal i la interfície els obre com qualsevol document de fora (en fa una còpia a la biblioteca).
//!
//! Les credencials (identificador de client i clau de l'API) són les de cada usuari: les posa ell a la
//! finestra de Google Drive i es desen a la configuració de l'app d'aquest ordinador, mai al codi.
use crate::drive::{access_token, random, read_client, DriveState};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

const GDOC: &str = "application/vnd.google-apps.document";
const GSLIDES: &str = "application/vnd.google-apps.presentation";
const DOCX: &str = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PPTX: &str = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
/// El que es pot triar al selector: Markdown i text, Word i PowerPoint, i els documents i presentacions de Google.
const MIMES: &str = "text/markdown,text/x-markdown,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.google-apps.document,application/vnd.google-apps.presentation";

#[derive(Deserialize, Debug, Clone, PartialEq)]
pub struct Picked {
    pub id: String,
    pub name: String,
    #[serde(rename = "mimeType", default)]
    pub mime: String,
}

#[derive(Serialize, Default)]
pub struct PickResult {
    /// Fitxers baixats (rutes absolutes a la carpeta temporal), en l'ordre en què s'han triat.
    paths: Vec<String>,
    /// Noms dels que no s'han pogut obrir (tipus que Quire Notes no llegeix o errors de baixada).
    skipped: Vec<String>,
}

/// El número de projecte de Google Cloud és el principi de l'identificador de client («123456-abc.apps…»).
/// El selector el necessita perquè els fitxers triats quedin oberts per a aquesta app.
pub fn project_number(client_id: &str) -> Option<String> {
    let n = client_id.split('-').next()?;
    (!n.is_empty() && n.chars().all(|c| c.is_ascii_digit())).then(|| n.to_string())
}

/// Nom del fitxer local i, si és un document de Google, el format al qual s'exporta.
/// `None`: Quire Notes no el pot obrir.
pub fn local_name(name: &str, mime: &str) -> Option<(String, Option<&'static str>)> {
    let clean: String = name.chars().map(|c| if matches!(c, '/' | '\\' | ':' | '\0') || c.is_control() { '-' } else { c }).collect();
    let clean = clean.trim().trim_start_matches('.').trim();
    let clean: String = clean.chars().take(120).collect();
    let stem = if clean.is_empty() { "Document".to_string() } else { clean };
    match mime {
        GDOC => Some((format!("{stem}.docx"), Some(DOCX))),
        GSLIDES => Some((format!("{stem}.pptx"), Some(PPTX))),
        _ => {
            let low = stem.to_lowercase();
            if [".md", ".markdown", ".txt", ".docx", ".pptx"].iter().any(|e| low.ends_with(e)) {
                Some((stem, None))
            } else if mime == DOCX {
                Some((format!("{stem}.docx"), None))
            } else if mime == PPTX {
                Some((format!("{stem}.pptx"), None))
            } else if mime == "text/markdown" || mime == "text/x-markdown" {
                Some((format!("{stem}.md"), None))
            } else if mime == "text/plain" {
                Some((format!("{stem}.txt"), None))
            } else {
                None
            }
        }
    }
}

/// La pàgina del selector. Les dades van en JSON dins d'un `<script>` (amb `</` escapat).
pub fn picker_page(token: &str, key: &str, app_id: &str, locale: &str) -> String {
    let (title, opening, done, cancelled, gone, offline, mine, shared, drives) = match locale {
        "es" => ("Abrir con Quire Notes", "Abriendo Google Drive…", "Hecho. Ya puedes volver a Quire Notes.", "Cancelado. Ya puedes volver a Quire Notes.", "Quire Notes ya no espera. Vuelve a intentarlo desde la app.", "No se ha podido cargar Google Drive. ¿Tienes conexión?", "Mis archivos", "Compartido conmigo", "Unidades compartidas"),
        "en" => ("Open with Quire Notes", "Opening Google Drive…", "Done. You can go back to Quire Notes.", "Cancelled. You can go back to Quire Notes.", "Quire Notes is no longer waiting. Try again from the app.", "Google Drive could not be loaded. Are you online?", "My files", "Shared with me", "Shared drives"),
        _ => ("Obre amb Quire Notes", "Obrint Google Drive…", "Fet. Ja pots tornar a Quire Notes.", "Cancel·lat. Ja pots tornar a Quire Notes.", "Quire Notes ja no espera. Torna-ho a provar des de l'app.", "No s'ha pogut carregar Google Drive. Tens connexió?", "Els meus fitxers", "Compartit amb mi", "Unitats compartides"),
    };
    let cfg = serde_json::json!({
        "token": token, "key": key, "app": app_id, "locale": locale, "mimes": MIMES,
        "title": title, "done": done, "cancelled": cancelled, "gone": gone, "offline": offline,
        "mine": mine, "shared": shared, "drives": drives,
    })
    .to_string()
    .replace("</", "<\\/");
    format!(
        r#"<!doctype html><meta charset=utf-8><meta name=referrer content=no-referrer><title>Quire Notes · Google Drive</title>
<body style="font:16px system-ui;margin:4em auto;max-width:28em;color:#2c2721;background:#fbf8f2"><h1 style="font-size:22px">Quire Notes</h1><p id=m>{opening}</p>
<script>
const C = {cfg};
const m = document.getElementById("m");
let sent = false;
function done(files) {{
  if (sent) return; sent = true;
  fetch(location.pathname.replace("/p/", "/done/"), {{ method: "POST", body: JSON.stringify(files) }})
    .then(() => {{ m.textContent = files.length ? C.done : C.cancelled; setTimeout(() => window.close(), 900); }})
    .catch(() => {{ m.textContent = C.gone; }});
}}
function start() {{
  gapi.load("picker", () => {{
    const P = google.picker;
    const view = (fn, label) => {{ const v = new P.DocsView(P.ViewId.DOCS).setMimeTypes(C.mimes).setIncludeFolders(true).setMode(P.DocsViewMode.LIST); fn(v); if (v.setLabel) v.setLabel(label); return v; }};
    new P.PickerBuilder()
      .addView(view((v) => v.setOwnedByMe(true), C.mine))
      .addView(view((v) => v.setOwnedByMe(false), C.shared))
      .addView(view((v) => v.setEnableDrives(true), C.drives))
      .enableFeature(P.Feature.MULTISELECT_ENABLED)
      .enableFeature(P.Feature.SUPPORT_DRIVES)
      .setOAuthToken(C.token).setDeveloperKey(C.key).setAppId(C.app).setLocale(C.locale).setTitle(C.title)
      .setCallback((d) => {{
        if (d.action === P.Action.PICKED) done(d.docs.map((x) => ({{ id: x.id, name: x.name, mimeType: x.mimeType }})));
        else if (d.action === P.Action.CANCEL) done([]);
      }})
      .build().setVisible(true);
  }});
}}
</script>
<script src="https://apis.google.com/js/api.js" onload="start()" onerror="m.textContent = C.offline"></script>"#
    )
}

/// Serveix la pàgina del selector i espera els fitxers triats (llista buida si es cancel·la).
/// Només respon a les rutes amb el `nonce`, perquè un altre programa de l'ordinador no en pugui treure el testimoni.
fn serve_pick(listener: &TcpListener, nonce: &str, page: &str, timeout: Duration) -> Result<Vec<Picked>, String> {
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let deadline = Instant::now() + timeout;
    let page_path = format!("/p/{nonce}");
    let done_path = format!("/done/{nonce}");
    loop {
        if Instant::now() > deadline {
            return Err("S'ha acabat el temps per triar fitxers a Google Drive. Torna-ho a provar.".into());
        }
        match listener.accept() {
            Ok((stream, _)) => {
                let _ = stream.set_nonblocking(false);
                let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
                if let Some(files) = handle(stream, &page_path, &done_path, page) {
                    return Ok(files);
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(120)),
            Err(e) => return Err(e.to_string()),
        }
    }
}

fn respond(mut s: &TcpStream, status: &str, ctype: &str, body: &str) {
    let _ = write!(s, "HTTP/1.1 {status}\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{body}", body.len());
}

fn handle(stream: TcpStream, page_path: &str, done_path: &str, page: &str) -> Option<Vec<Picked>> {
    let mut r = BufReader::new(&stream);
    let mut line = String::new();
    r.read_line(&mut line).ok()?;
    let mut parts = line.split_whitespace();
    let (method, path) = (parts.next()?.to_string(), parts.next()?.to_string());
    let mut len = 0usize;
    loop {
        let mut h = String::new();
        if r.read_line(&mut h).ok()? == 0 || h.trim().is_empty() {
            break;
        }
        if let Some((k, v)) = h.split_once(':') {
            if k.trim().eq_ignore_ascii_case("content-length") {
                len = v.trim().parse().unwrap_or(0);
            }
        }
    }
    if method == "GET" && path == page_path {
        respond(&stream, "200 OK", "text/html; charset=utf-8", page);
        return None;
    }
    if method == "POST" && path == done_path && len <= 1_000_000 {
        let mut body = vec![0u8; len];
        r.read_exact(&mut body).ok()?;
        respond(&stream, "200 OK", "text/plain", "ok");
        return Some(serde_json::from_slice::<Vec<Picked>>(&body).unwrap_or_default());
    }
    respond(&stream, "404 Not Found", "text/plain", "");
    None
}

fn base() -> String {
    #[cfg(test)]
    if let Some(b) = TEST_BASE.with(|b| b.borrow().clone()) {
        return b;
    }
    "https://www.googleapis.com".into()
}
#[cfg(test)]
thread_local!(static TEST_BASE: std::cell::RefCell<Option<String>> = const { std::cell::RefCell::new(None) });

/// Baixa un fitxer triat a `dest` (els documents de Google s'exporten a Word o PowerPoint).
fn download(token: &str, f: &Picked, export: Option<&str>, dest: &Path) -> Result<(), String> {
    let id = f.id.replace(|c: char| !(c.is_ascii_alphanumeric() || c == '-' || c == '_'), "");
    let url = match export {
        Some(m) => format!("{}/drive/v3/files/{id}/export?mimeType={}", base(), m.replace('+', "%2B")),
        None => format!("{}/drive/v3/files/{id}?alt=media&supportsAllDrives=true", base()),
    };
    let resp = ureq::get(&url).set("Authorization", &format!("Bearer {token}")).call().map_err(crate::drive::http_err)?;
    let mut bytes = Vec::new();
    resp.into_reader().take(200 * 1024 * 1024).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    fs::write(dest, bytes).map_err(|e| e.to_string())
}

/// Baixa els fitxers triats a una carpeta temporal nova i en torna les rutes.
fn fetch_all(token: &str, files: &[Picked], tmp: &Path) -> PickResult {
    let mut out = PickResult::default();
    for (i, f) in files.iter().enumerate() {
        let Some((name, export)) = local_name(&f.name, &f.mime) else {
            out.skipped.push(f.name.clone());
            continue;
        };
        // Una subcarpeta per fitxer: dos fitxers amb el mateix nom no es trepitgen.
        let d = tmp.join(i.to_string());
        let dest = d.join(&name);
        match fs::create_dir_all(&d).map_err(|e| e.to_string()).and_then(|_| download(token, f, export, &dest)) {
            Ok(()) => out.paths.push(dest.to_string_lossy().into_owned()),
            Err(_) => out.skipped.push(f.name.clone()),
        }
    }
    out
}

/// Obre el selector de Google al navegador i baixa el que s'hi triï.
#[tauri::command(async)]
pub fn drive_pick(app: AppHandle, state: tauri::State<'_, DriveState>, locale: String) -> Result<PickResult, String> {
    let c = read_client(&app).ok_or("Google Drive no està configurat")?;
    if c.api_key.is_empty() {
        return Err("Per obrir fitxers de Drive cal la clau de l'API de Google (a la finestra de Google Drive)".into());
    }
    let app_id = project_number(&c.client_id).ok_or("L'identificador de client de Google no té el format habitual")?;
    let token = access_token(&app, &state)?;
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let nonce = random(16);
    let page = picker_page(&token, &c.api_key, &app_id, &locale);
    tauri_plugin_opener::open_url(format!("http://127.0.0.1:{port}/p/{nonce}"), None::<&str>).map_err(|e| e.to_string())?;
    let files = serve_pick(&listener, &nonce, &page, Duration::from_secs(600))?;
    if files.is_empty() {
        return Ok(PickResult::default());
    }
    // Carpeta temporal: la de memòria cau de l'app (es buida cada vegada; els fitxers ja s'han copiat a la biblioteca).
    let root: PathBuf = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("drive-picks");
    let _ = fs::remove_dir_all(&root);
    let tmp = root.join(random(6));
    fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    let r = fetch_all(&token, &files, &tmp);
    // Els fitxers baixats els ha triat l'usuari al selector: la interfície els pot llegir per copiar-los a la biblioteca.
    for p in &r.paths {
        crate::dialogs::approve(&app, p);
    }
    Ok(r)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn noms_i_projecte() {
        assert_eq!(project_number("123456789-abc.apps.googleusercontent.com").as_deref(), Some("123456789"));
        assert_eq!(project_number("abc-123.apps.googleusercontent.com"), None);
        assert_eq!(local_name("Memòria", GDOC), Some(("Memòria.docx".into(), Some(DOCX))));
        assert_eq!(local_name("Diapos", GSLIDES), Some(("Diapos.pptx".into(), Some(PPTX))));
        assert_eq!(local_name("notes.md", "application/octet-stream"), Some(("notes.md".into(), None)));
        assert_eq!(local_name("Treball", DOCX), Some(("Treball.docx".into(), None)));
        assert_eq!(local_name("../../etc/passwd", "text/plain"), Some(("-..-etc-passwd.txt".into(), None)));
        assert_eq!(local_name("foto.png", "image/png"), None);
    }

    #[test]
    fn pagina_sense_trencar_el_script() {
        let p = picker_page("tok</script><b>", "KEY", "123", "ca");
        assert!(!p.contains("tok</script>"));
        assert!(p.contains("Compartit amb mi"));
        assert!(p.contains("\"app\":\"123\""));
    }

    #[test]
    fn serveix_la_pagina_i_rep_els_triats() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        let client = std::thread::spawn(move || {
            let get = |path: &str| {
                let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
                write!(s, "GET {path} HTTP/1.1\r\nHost: x\r\n\r\n").unwrap();
                let mut out = String::new();
                s.read_to_string(&mut out).unwrap();
                out
            };
            assert!(get("/p/altre").starts_with("HTTP/1.1 404"));
            assert!(get("/p/N0NCE").contains("PAGINA"));
            let body = r#"[{"id":"a1","name":"Doc","mimeType":"application/vnd.google-apps.document"}]"#;
            let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
            write!(s, "POST /done/N0NCE HTTP/1.1\r\nHost: x\r\nContent-Length: {}\r\n\r\n{body}", body.len()).unwrap();
            let mut out = String::new();
            s.read_to_string(&mut out).unwrap();
            assert!(out.ends_with("ok"));
        });
        let got = serve_pick(&l, "N0NCE", "PAGINA", Duration::from_secs(10)).unwrap();
        client.join().unwrap();
        assert_eq!(got, vec![Picked { id: "a1".into(), name: "Doc".into(), mime: GDOC.into() }]);
    }

    #[test]
    fn baixa_i_exporta() {
        // Servidor de Drive de mentida: exporta els documents de Google i baixa la resta.
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        let srv = std::thread::spawn(move || {
            for _ in 0..2 {
                let (s, _) = l.accept().unwrap();
                let mut line = String::new();
                BufReader::new(&s).read_line(&mut line).unwrap();
                let body = if line.contains("/export?mimeType=") { "DOCX" } else { "# Hola" };
                respond(&s, "200 OK", "application/octet-stream", body);
            }
        });
        TEST_BASE.with(|b| *b.borrow_mut() = Some(format!("http://127.0.0.1:{port}")));
        let d = tempfile::tempdir().unwrap();
        let files = vec![
            Picked { id: "g1".into(), name: "Memòria".into(), mime: GDOC.into() },
            Picked { id: "m1".into(), name: "notes.md".into(), mime: "text/markdown".into() },
            Picked { id: "i1".into(), name: "foto.png".into(), mime: "image/png".into() },
        ];
        let r = fetch_all("tok", &files, d.path());
        srv.join().unwrap();
        assert_eq!(r.skipped, vec!["foto.png".to_string()]);
        assert_eq!(fs::read_to_string(&r.paths[0]).unwrap(), "DOCX");
        assert!(r.paths[0].ends_with("Memòria.docx"));
        assert_eq!(fs::read_to_string(&r.paths[1]).unwrap(), "# Hola");
    }
}
