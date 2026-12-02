//! Zotero: cerca a la biblioteca de Zotero de l'ordinador a través de la seva API local
//! (Zotero 7: Configuració → Avançat → «Permet que altres aplicacions d'aquest ordinador es comuniquin amb Zotero»).
//! Només es parla amb 127.0.0.1:23119 i només es llegeix: torna les referències en CSL JSON.
use std::time::Duration;

const BASE: &str = "http://127.0.0.1:23119/api/users/0";

fn enc(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

fn url(q: &str, limit: u32) -> String {
    let q = q.trim();
    let mut u = format!("{BASE}/items/top?format=csljson&limit={}&sort=dateModified&direction=desc", limit.clamp(1, 100));
    if !q.is_empty() {
        u.push_str("&qmode=titleCreatorYear&q=");
        u.push_str(&enc(q));
    }
    u
}

/// Busca a Zotero (títol, autor o any). Sense text, les darreres fonts afegides.
#[tauri::command(async)]
pub fn zotero_search(q: String) -> Result<String, String> {
    let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(8)).build();
    match agent.get(&url(&q, 40)).set("Zotero-API-Version", "3").call() {
        Ok(r) => r.into_string().map_err(|e| e.to_string()),
        Err(ureq::Error::Status(403, _)) | Err(ureq::Error::Status(404, _)) => Err("zotero:off".into()),
        Err(ureq::Error::Status(code, _)) => Err(format!("Zotero ha respost amb un error ({code}).")),
        Err(ureq::Error::Transport(_)) => Err("zotero:closed".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn url_de_cerca() {
        assert_eq!(url("", 40), "http://127.0.0.1:23119/api/users/0/items/top?format=csljson&limit=40&sort=dateModified&direction=desc");
        assert!(url("Pérez 2020", 10).ends_with("&qmode=titleCreatorYear&q=P%C3%A9rez%202020"));
        assert!(url("a&b=c", 10).ends_with("q=a%26b%3Dc"), "la cerca no pot afegir paràmetres");
    }
}
