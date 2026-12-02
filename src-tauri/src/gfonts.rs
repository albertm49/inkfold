//! Google Fonts: llista de famílies i descàrrega d'una família a la biblioteca (`.inkfold/fonts/<Família>/`).
//! Només es parla amb fonts.google.com, fonts.googleapis.com i fonts.gstatic.com, i només en buscar o importar
//! una tipografia; després es fa servir des del disc, sense connexió.
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

/// Navegador modern: Google Fonts només dona WOFF2 si el demana un navegador que el sap llegir.
const UA: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

#[derive(Serialize, Deserialize, Clone)]
pub struct GFont {
    family: String,
    category: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Face {
    file: String,
    style: String,
    weight: String,
    range: String,
}

#[derive(Serialize, Deserialize)]
struct Meta {
    family: String,
    category: String,
    faces: Vec<Face>,
}

static LIST: Mutex<Option<Vec<GFont>>> = Mutex::new(None);

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new().timeout(Duration::from_secs(20)).build()
}

fn net_err(e: ureq::Error) -> String {
    match e {
        ureq::Error::Status(400, _) | ureq::Error::Status(404, _) => "Google Fonts no té cap tipografia amb aquest nom.".into(),
        ureq::Error::Status(code, _) => format!("Google Fonts ha respost amb un error ({code})."),
        ureq::Error::Transport(_) => "No s'ha pogut connectar amb Google Fonts. Comprova la connexió.".into(),
    }
}

/// Un nom de família segur: lletres, xifres i espais (com els de Google Fonts).
pub fn valid_family(f: &str) -> bool {
    !f.is_empty() && f.len() <= 60 && f.chars().all(|c| c.is_ascii_alphanumeric() || c == ' ') && !f.starts_with(' ')
}

fn fonts_dir(root: &Path) -> PathBuf {
    root.join(crate::vault::APP_DIR).join("fonts")
}

/// La llista de famílies de Google Fonts, de més a menys popular.
pub fn list() -> Result<String, String> {
    if let Some(l) = LIST.lock().unwrap().as_ref() {
        return serde_json::to_string(l).map_err(|e| e.to_string());
    }
    let body = agent().get("https://fonts.google.com/metadata/fonts").set("User-Agent", UA).call().map_err(net_err)?.into_string().map_err(|e| e.to_string())?;
    let out = parse_list(&body)?;
    *LIST.lock().unwrap() = Some(out.clone());
    serde_json::to_string(&out).map_err(|e| e.to_string())
}

fn parse_list(body: &str) -> Result<Vec<GFont>, String> {
    // La resposta comença amb «)]}'» per seguretat: el JSON va a partir de la primera clau.
    let json = &body[body.find('{').ok_or("Resposta de Google Fonts inesperada")?..];
    let v: serde_json::Value = serde_json::from_str(json).map_err(|e| e.to_string())?;
    let mut items: Vec<(i64, GFont)> = v["familyMetadataList"]
        .as_array()
        .ok_or("Resposta de Google Fonts inesperada")?
        .iter()
        .filter_map(|f| {
            let family = f["family"].as_str()?.to_string();
            if !valid_family(&family) {
                return None;
            }
            let category = f["category"].as_str().unwrap_or("").to_string();
            Some((f["popularity"].as_i64().unwrap_or(i64::MAX), GFont { family, category }))
        })
        .collect();
    items.sort_by_key(|(p, _)| *p);
    Ok(items.into_iter().map(|(_, f)| f).collect())
}

/// Les regles @font-face del CSS de Google Fonts: estil, pes, adreça del fitxer i rang de caràcters.
fn parse_css(css: &str) -> Vec<(String, String, String, String, String)> {
    let mut out = vec![];
    let mut subset = String::new();
    for part in css.split("@font-face") {
        // Google posa el nom del subconjunt en un comentari just abans: /* latin-ext */
        let body_end = part.find('}').unwrap_or(part.len());
        let body = &part[..body_end];
        let get = |k: &str| -> String {
            body.find(k).map(|i| body[i + k.len()..].split(';').next().unwrap_or("").trim().trim_matches(':').trim().to_string()).unwrap_or_default()
        };
        let src = get("src");
        if let Some(u) = src.split("url(").nth(1).and_then(|s| s.split(')').next()) {
            out.push((subset.clone(), get("font-style"), get("font-weight"), u.trim_matches(|c| c == '\'' || c == '"').to_string(), get("unicode-range")));
        }
        let tail = &part[part.rfind('}').map(|i| i + 1).unwrap_or(0)..];
        if let Some(c) = tail.rfind("/*") {
            subset = tail[c + 2..].split("*/").next().unwrap_or("").trim().to_string();
        }
    }
    out
}

/// Baixa la família (normal i cursiva, regular i negreta, alfabets llatins) a la biblioteca.
pub fn install(root: &Path, family: &str) -> Result<(), String> {
    if !valid_family(family) {
        return Err("Aquest nom de tipografia no és vàlid.".into());
    }
    let fam = family.replace(' ', "+");
    let tries = [format!("{fam}:ital,wght@0,400;0,700;1,400;1,700"), format!("{fam}:wght@400;700"), fam.clone()];
    let mut css = None;
    let mut last = String::new();
    for q in &tries {
        match agent().get(&format!("https://fonts.googleapis.com/css2?family={q}&display=swap")).set("User-Agent", UA).call() {
            Ok(r) => {
                css = Some(r.into_string().map_err(|e| e.to_string())?);
                break;
            }
            Err(e) => last = net_err(e),
        }
    }
    let css = css.ok_or(last)?;
    let faces = parse_css(&css);
    let keep: Vec<_> = faces.iter().filter(|f| f.0.is_empty() || f.0 == "latin" || f.0 == "latin-ext").collect();
    if keep.is_empty() {
        return Err("Aquesta tipografia no té lletres per a l'alfabet llatí.".into());
    }
    let dir = fonts_dir(root).join(family);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut meta = Meta { family: family.into(), category: category_of(family), faces: vec![] };
    for (i, (subset, style, weight, url, range)) in keep.iter().enumerate() {
        if !url.starts_with("https://fonts.gstatic.com/") {
            continue;
        }
        let mut bytes = vec![];
        agent().get(url).set("User-Agent", UA).call().map_err(net_err)?.into_reader().read_to_end(&mut bytes).map_err(|e| e.to_string())?;
        let style = if style == "italic" { "italic" } else { "normal" };
        let weight: String = weight.chars().filter(|c| c.is_ascii_digit() || *c == ' ').collect();
        let file = format!("{style}-{}-{}-{i}.woff2", if weight.is_empty() { "400" } else { weight.trim() }, if subset.is_empty() { "all" } else { subset }).replace(' ', "_");
        fs::write(dir.join(&file), &bytes).map_err(|e| e.to_string())?;
        meta.faces.push(Face { file, style: style.into(), weight: if weight.trim().is_empty() { "400".into() } else { weight.trim().into() }, range: range.clone() });
    }
    fs::write(dir.join("font.json"), serde_json::to_string_pretty(&meta).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

fn category_of(family: &str) -> String {
    LIST.lock().unwrap().as_ref().and_then(|l| l.iter().find(|f| f.family == family).map(|f| f.category.clone())).unwrap_or_default()
}

/// Les famílies importades a la biblioteca, amb els seus fitxers.
pub fn installed(root: &Path) -> Result<String, String> {
    let mut out = vec![];
    if let Ok(rd) = fs::read_dir(fonts_dir(root)) {
        for e in rd.flatten() {
            if let Ok(s) = fs::read_to_string(e.path().join("font.json")) {
                if let Ok(m) = serde_json::from_str::<Meta>(&s) {
                    if valid_family(&m.family) {
                        out.push(m);
                    }
                }
            }
        }
    }
    out.sort_by(|a, b| a.family.cmp(&b.family));
    serde_json::to_string(&out).map_err(|e| e.to_string())
}

/// Un fitxer d'una família importada, en base64.
pub fn data(root: &Path, family: &str, file: &str) -> Result<String, String> {
    use base64::Engine;
    if !valid_family(family) || !file.ends_with(".woff2") || file.contains('/') || file.contains('\\') || file.contains("..") {
        return Err("Fitxer de tipografia no vàlid".into());
    }
    let bytes = fs::read(fonts_dir(root).join(family).join(file)).map_err(|e| e.to_string())?;
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

pub fn remove(root: &Path, family: &str) -> Result<(), String> {
    if !valid_family(family) {
        return Err("Aquest nom de tipografia no és vàlid.".into());
    }
    let d = fonts_dir(root).join(family);
    if d.is_dir() {
        fs::remove_dir_all(d).map_err(|e| e.to_string())?;
    }
    Ok(())
}

use std::io::Read;

#[cfg(test)]
mod tests {
    use super::*;
    /// Fa servir la xarxa: `cargo test baixa_de_debo -- --ignored`.
    #[test]
    #[ignore]
    fn baixa_de_debo() {
        let dir = std::env::temp_dir().join(format!("qn-fonts-{}", std::process::id()));
        install(&dir, "Lato").unwrap();
        let j: serde_json::Value = serde_json::from_str(&installed(&dir).unwrap()).unwrap();
        let faces = j[0]["faces"].as_array().unwrap();
        assert!(faces.len() >= 4, "{faces:?}");
        assert!(!data(&dir, "Lato", faces[0]["file"].as_str().unwrap()).unwrap().is_empty());
        assert!(list().unwrap().contains("\"Roboto\""));
        let _ = std::fs::remove_dir_all(dir);
    }
    #[test]
    fn noms_segurs() {
        assert!(valid_family("Open Sans"));
        assert!(!valid_family("../x"));
        assert!(!valid_family("A;b"));
        assert!(!valid_family(""));
    }
    #[test]
    fn llegeix_css_de_google() {
        let css = "/* cyrillic */\n@font-face {\n  font-family: 'Lora';\n  font-style: normal;\n  font-weight: 400;\n  src: url(https://fonts.gstatic.com/s/lora/v1/cyr.woff2) format('woff2');\n  unicode-range: U+0400-045F;\n}\n/* latin */\n@font-face {\n  font-family: 'Lora';\n  font-style: italic;\n  font-weight: 700;\n  src: url(https://fonts.gstatic.com/s/lora/v1/lat.woff2) format('woff2');\n  unicode-range: U+0000-00FF, U+0131;\n}\n";
        let f = parse_css(css);
        assert_eq!(f.len(), 2);
        assert_eq!(f[0].0, "cyrillic");
        assert_eq!(f[1], ("latin".into(), "italic".into(), "700".into(), "https://fonts.gstatic.com/s/lora/v1/lat.woff2".into(), "U+0000-00FF, U+0131".into()));
    }
    #[test]
    fn llegeix_la_llista() {
        let body = ")]}'\n{\"familyMetadataList\":[{\"family\":\"B\",\"category\":\"Serif\",\"popularity\":2},{\"family\":\"A\",\"category\":\"Sans Serif\",\"popularity\":1},{\"family\":\"../bad\",\"popularity\":0}]}";
        let l = parse_list(body).unwrap();
        assert_eq!(l.iter().map(|f| f.family.as_str()).collect::<Vec<_>>(), vec!["A", "B"]);
    }
}
