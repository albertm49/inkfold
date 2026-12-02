//! Connexió amb Google Drive (permís limitat `drive.file`: només els fitxers que crea o obre Quire Notes).
//! Inici de sessió OAuth 2.0 per a apps d'escriptori: PKCE i redirecció a un port local (127.0.0.1),
//! amb el navegador del sistema. La credencial (identificador i secret de client de Google Cloud, que en
//! una app d'escriptori no són secrets de debò) i el testimoni de refresc es desen a la carpeta de
//! configuració de l'app, amb permisos 600, mai dins de la biblioteca. Les crides a l'API de Drive les fa
//! la interfície amb el testimoni d'accés que torna `drive_access_token`.
use base64::Engine;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

const AUTH: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN: &str = "https://oauth2.googleapis.com/token";
const REVOKE: &str = "https://oauth2.googleapis.com/revoke";
const SCOPE: &str = "https://www.googleapis.com/auth/drive.file openid email";

#[derive(Serialize, Deserialize, Clone, Default)]
pub struct Client {
    pub client_id: String,
    #[serde(default)]
    pub client_secret: String,
    /// Clau de l'API de Google (opcional): només cal per obrir fitxers de Drive amb el selector de Google.
    #[serde(default)]
    pub api_key: String,
}
#[derive(Serialize, Deserialize, Clone, Default)]
struct Saved {
    refresh_token: String,
    #[serde(default)]
    email: String,
}
#[derive(Serialize)]
pub struct Status {
    configured: bool,
    connected: bool,
    email: String,
    client_id: String,
    has_api_key: bool,
}

/// Testimoni d'accés a la memòria (dura una hora).
pub struct DriveState(pub Mutex<Option<(String, Instant)>>);

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_config_dir().map_err(|e| e.to_string())
}
fn write_private(p: &PathBuf, data: &str) -> Result<(), String> {
    if let Some(d) = p.parent() {
        fs::create_dir_all(d).map_err(|e| e.to_string())?;
    }
    fs::write(p, data).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(p, fs::Permissions::from_mode(0o600));
    }
    Ok(())
}
pub(crate) fn read_client(app: &AppHandle) -> Option<Client> {
    let s = fs::read_to_string(dir(app).ok()?.join("drive-client.json")).ok()?;
    serde_json::from_str::<Client>(&s).ok().filter(|c| !c.client_id.trim().is_empty())
}
fn read_saved(app: &AppHandle) -> Option<Saved> {
    let s = fs::read_to_string(dir(app).ok()?.join("drive-token.json")).ok()?;
    serde_json::from_str::<Saved>(&s).ok().filter(|t| !t.refresh_token.is_empty())
}

#[tauri::command]
pub fn drive_status(app: AppHandle) -> Status {
    let c = read_client(&app);
    let s = read_saved(&app);
    Status {
        configured: c.is_some(),
        connected: s.is_some(),
        email: s.map(|x| x.email).unwrap_or_default(),
        has_api_key: c.as_ref().is_some_and(|x| !x.api_key.is_empty()),
        client_id: c.map(|x| x.client_id).unwrap_or_default(),
    }
}

#[tauri::command]
pub fn drive_set_client(app: AppHandle, client_id: String, client_secret: String) -> Result<(), String> {
    let id = client_id.trim();
    if !id.ends_with(".apps.googleusercontent.com") {
        return Err("L'identificador de client de Google acaba en «.apps.googleusercontent.com»".into());
    }
    // La clau de l'API es conserva si ja n'hi havia una (es canvia a part, amb `drive_set_api_key`).
    let api_key = read_client(&app).map(|c| c.api_key).unwrap_or_default();
    let c = Client { client_id: id.to_string(), client_secret: client_secret.trim().to_string(), api_key };
    write_private(&dir(&app)?.join("drive-client.json"), &serde_json::to_string(&c).map_err(|e| e.to_string())?)
}

/// Desa (o treu, si és buida) la clau de l'API de Google de l'usuari, la que fa servir el selector de fitxers.
#[tauri::command]
pub fn drive_set_api_key(app: AppHandle, api_key: String) -> Result<(), String> {
    let mut c = read_client(&app).ok_or("Primer cal posar l'identificador de client de Google")?;
    let k = api_key.trim();
    if !k.is_empty() && (k.len() < 20 || k.contains(char::is_whitespace)) {
        return Err("Aquesta no sembla una clau de l'API de Google (comença per «AIza»)".into());
    }
    c.api_key = k.to_string();
    write_private(&dir(&app)?.join("drive-client.json"), &serde_json::to_string(&c).map_err(|e| e.to_string())?)
}

fn b64url(b: &[u8]) -> String {
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(b)
}
pub(crate) fn random(n: usize) -> String {
    use rand::RngCore;
    let mut v = vec![0u8; n];
    rand::thread_rng().fill_bytes(&mut v);
    b64url(&v)
}
fn pct(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}
fn query_param(q: &str, key: &str) -> Option<String> {
    q.split('&').find_map(|kv| {
        let (k, v) = kv.split_once('=')?;
        (k == key).then(|| {
            let v = v.replace('+', " ");
            let mut out = Vec::new();
            let b = v.as_bytes();
            let mut i = 0;
            while i < b.len() {
                if b[i] == b'%' && i + 2 < b.len() {
                    if let Ok(x) = u8::from_str_radix(&v[i + 1..i + 3], 16) {
                        out.push(x);
                        i += 3;
                        continue;
                    }
                }
                out.push(b[i]);
                i += 1;
            }
            String::from_utf8_lossy(&out).into_owned()
        })
    })
}

/// L'adreça de correu del compte, del `id_token` (JWT) que torna Google.
fn email_of(id_token: &str) -> String {
    let part = id_token.split('.').nth(1).unwrap_or("");
    base64::engine::general_purpose::URL_SAFE_NO_PAD
        .decode(part.trim_end_matches('='))
        .ok()
        .and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok())
        .and_then(|v| v.get("email").and_then(|e| e.as_str()).map(String::from))
        .unwrap_or_default()
}

const PAGE_OK: &str = "<!doctype html><meta charset=utf-8><title>Quire Notes</title><body style=\"font:16px system-ui;margin:4em auto;max-width:28em;color:#2c2721;background:#fbf8f2\"><h1 style=\"font-size:22px\">Fet!</h1><p>Quire Notes ja està connectat amb Google Drive. Ja pots tancar aquesta pestanya i tornar a l'app.</p>";
const PAGE_ERR: &str = "<!doctype html><meta charset=utf-8><title>Quire Notes</title><body style=\"font:16px system-ui;margin:4em auto;max-width:28em;color:#2c2721;background:#fbf8f2\"><h1 style=\"font-size:22px\">No s'ha connectat</h1><p>Torna a Quire Notes i prova-ho de nou.</p>";

/// Obre el navegador per iniciar la sessió i espera la resposta al port local (com a molt 5 minuts).
#[tauri::command(async)]
pub fn drive_connect(app: AppHandle, state: tauri::State<'_, DriveState>) -> Result<String, String> {
    let c = read_client(&app).ok_or("Primer cal posar l'identificador de client de Google")?;
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let redirect = format!("http://127.0.0.1:{port}");
    let verifier = random(48);
    let challenge = b64url(&Sha256::digest(verifier.as_bytes()));
    let st = random(16);
    let url = format!(
        "{AUTH}?client_id={}&redirect_uri={}&response_type=code&scope={}&code_challenge={challenge}&code_challenge_method=S256&state={st}&access_type=offline&prompt=consent",
        pct(&c.client_id),
        pct(&redirect),
        pct(SCOPE)
    );
    tauri_plugin_opener::open_url(&url, None::<&str>).map_err(|e| e.to_string())?;

    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let deadline = Instant::now() + Duration::from_secs(300);
    let code = loop {
        if Instant::now() > deadline {
            return Err("S'ha acabat el temps per iniciar la sessió a Google. Torna-ho a provar.".into());
        }
        match listener.accept() {
            Ok((mut stream, _)) => {
                let _ = stream.set_nonblocking(false);
                let mut line = String::new();
                let _ = BufReader::new(&stream).read_line(&mut line);
                // GET /?code=…&state=… HTTP/1.1
                let q = line.split_whitespace().nth(1).and_then(|p| p.split_once('?')).map(|x| x.1.to_string()).unwrap_or_default();
                let code = query_param(&q, "code");
                let ok = code.is_some() && query_param(&q, "state").as_deref() == Some(st.as_str());
                let body = if ok { PAGE_OK } else { PAGE_ERR };
                let _ = write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}", body.len(), body);
                if q.is_empty() {
                    continue; // favicon o una altra petició
                }
                if let Some(e) = query_param(&q, "error") {
                    return Err(if e == "access_denied" { "Has cancel·lat el permís a Google.".into() } else { format!("Google ha tornat un error: {e}") });
                }
                if !ok {
                    return Err("La resposta de Google no és vàlida. Torna-ho a provar.".into());
                }
                break code.unwrap();
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(150)),
            Err(e) => return Err(e.to_string()),
        }
    };

    let mut form = vec![("code", code.as_str()), ("client_id", c.client_id.as_str()), ("code_verifier", verifier.as_str()), ("grant_type", "authorization_code"), ("redirect_uri", redirect.as_str())];
    if !c.client_secret.is_empty() {
        form.push(("client_secret", c.client_secret.as_str()));
    }
    let r: serde_json::Value = ureq::post(TOKEN).send_form(&form).map_err(http_err)?.into_json().map_err(|e| e.to_string())?;
    let refresh = r.get("refresh_token").and_then(|v| v.as_str()).ok_or("Google no ha tornat el permís (refresh token). Torna-ho a provar.")?;
    let email = email_of(r.get("id_token").and_then(|v| v.as_str()).unwrap_or(""));
    let saved = Saved { refresh_token: refresh.to_string(), email: email.clone() };
    write_private(&dir(&app)?.join("drive-token.json"), &serde_json::to_string(&saved).map_err(|e| e.to_string())?)?;
    if let (Some(a), Some(exp)) = (r.get("access_token").and_then(|v| v.as_str()), r.get("expires_in").and_then(|v| v.as_u64())) {
        *state.0.lock().unwrap() = Some((a.to_string(), Instant::now() + Duration::from_secs(exp.saturating_sub(60))));
    }
    Ok(email)
}

pub fn http_err(e: ureq::Error) -> String {
    match e {
        ureq::Error::Status(code, r) => {
            let body = r.into_string().unwrap_or_default();
            if body.contains("invalid_grant") {
                "El permís de Google ha caducat o s'ha retirat. Torna a connectar Google Drive.".into()
            } else if body.contains("invalid_client") {
                "Google no reconeix l'identificador o el secret de client. Revisa'ls.".into()
            } else {
                format!("Google ha tornat un error ({code})")
            }
        }
        ureq::Error::Transport(_) => "No hi ha connexió amb Google.".into(),
    }
}

/// Un testimoni d'accés vàlid (es renova amb el de refresc quan cal).
#[tauri::command(async)]
pub fn drive_access_token(app: AppHandle, state: tauri::State<'_, DriveState>) -> Result<String, String> {
    access_token(&app, &state)
}

pub(crate) fn access_token(app: &AppHandle, state: &DriveState) -> Result<String, String> {
    if let Some((t, exp)) = state.0.lock().unwrap().clone() {
        if Instant::now() < exp {
            return Ok(t);
        }
    }
    let c = read_client(app).ok_or("Google Drive no està configurat")?;
    let s = read_saved(app).ok_or("Google Drive no està connectat")?;
    let mut form = vec![("refresh_token", s.refresh_token.as_str()), ("client_id", c.client_id.as_str()), ("grant_type", "refresh_token")];
    if !c.client_secret.is_empty() {
        form.push(("client_secret", c.client_secret.as_str()));
    }
    let r: serde_json::Value = ureq::post(TOKEN).send_form(&form).map_err(http_err)?.into_json().map_err(|e| e.to_string())?;
    let a = r.get("access_token").and_then(|v| v.as_str()).ok_or("Google no ha tornat cap testimoni d'accés")?.to_string();
    let exp = r.get("expires_in").and_then(|v| v.as_u64()).unwrap_or(3600);
    *state.0.lock().unwrap() = Some((a.clone(), Instant::now() + Duration::from_secs(exp.saturating_sub(60))));
    Ok(a)
}

/// Desconnecta: retira el permís a Google (si es pot) i esborra el testimoni desat.
#[tauri::command(async)]
pub fn drive_disconnect(app: AppHandle, state: tauri::State<'_, DriveState>) -> Result<(), String> {
    if let Some(s) = read_saved(&app) {
        let _ = ureq::post(REVOKE).send_form(&[("token", s.refresh_token.as_str())]);
    }
    *state.0.lock().unwrap() = None;
    let _ = fs::remove_file(dir(&app)?.join("drive-token.json"));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn params_i_codificacio() {
        assert_eq!(query_param("code=4%2F0Ab&state=x", "code").as_deref(), Some("4/0Ab"));
        assert_eq!(query_param("a=1&state=x", "state").as_deref(), Some("x"));
        assert_eq!(pct("a b/c"), "a%20b%2Fc");
        // {"email":"a@b.cat"}
        let tok = format!("x.{}.y", b64url(br#"{"email":"a@b.cat"}"#));
        assert_eq!(email_of(&tok), "a@b.cat");
        // PKCE: el repte és el SHA-256 del verificador, en base64url sense farciment.
        assert_eq!(b64url(&Sha256::digest(b"dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    }
}
