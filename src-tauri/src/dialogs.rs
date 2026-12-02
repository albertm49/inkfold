//! Diàlegs del sistema per triar fitxers i carpetes, i la llista de rutes que l'usuari hi ha triat.
//!
//! Seguretat: les ordres que llegeixen o escriuen **fora de la biblioteca** (obrir un document o una imatge de
//! fora, exportar, obrir una biblioteca) només accepten rutes que l'usuari ha triat ell mateix en un d'aquests
//! diàlegs (o que Quire Notes ha creat, com la biblioteca d'exemple o els fitxers baixats de Drive). Així, ni que
//! algun dia s'aconseguís fer córrer codi dins de la finestra, no podria llegir ni sobreescriure fitxers
//! qualssevol de l'ordinador: el diàleg el veu i el respon la persona.
use serde::Deserialize;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

#[derive(Default)]
pub struct Approved(Mutex<HashSet<PathBuf>>);

fn norm(p: &Path) -> PathBuf {
    p.components().collect()
}

/// Dona permís a una ruta triada per l'usuari (o creada per l'app).
pub fn approve(app: &AppHandle, p: impl AsRef<Path>) {
    if let Some(st) = app.try_state::<Approved>() {
        st.0.lock().unwrap().insert(norm(p.as_ref()));
    }
}

/// Si l'usuari ha triat aquesta ruta en un diàleg.
pub fn is_approved(app: &AppHandle, p: impl AsRef<Path>) -> bool {
    app.try_state::<Approved>().is_some_and(|st| st.0.lock().unwrap().contains(&norm(p.as_ref())))
}

/// Error si la ruta no l'ha triat l'usuari.
pub fn require(app: &AppHandle, p: impl AsRef<Path>) -> Result<(), String> {
    if is_approved(app, &p) {
        Ok(())
    } else {
        Err("Per seguretat, Quire Notes només obre o desa fitxers de fora de la biblioteca que hagis triat tu. Torna-ho a triar.".into())
    }
}

#[derive(Deserialize)]
pub struct Filter {
    name: String,
    extensions: Vec<String>,
}

fn path_of(f: tauri_plugin_dialog::FilePath) -> Option<PathBuf> {
    f.into_path().ok()
}

/// Diàleg per triar una carpeta.
#[tauri::command(async)]
pub fn pick_folder(app: AppHandle, title: String) -> Option<String> {
    let p = app.dialog().file().set_title(title).blocking_pick_folder().and_then(path_of)?;
    approve(&app, &p);
    Some(p.to_string_lossy().into_owned())
}

/// Diàleg per triar un fitxer (amb els filtres de tipus que es mostren).
#[tauri::command(async)]
pub fn pick_file(app: AppHandle, title: String, filters: Vec<Filter>) -> Option<String> {
    let mut d = app.dialog().file().set_title(title);
    for f in &filters {
        let ext: Vec<&str> = f.extensions.iter().map(String::as_str).collect();
        d = d.add_filter(&f.name, &ext);
    }
    let p = d.blocking_pick_file().and_then(path_of)?;
    approve(&app, &p);
    Some(p.to_string_lossy().into_owned())
}

/// Diàleg «Desa com a…».
#[tauri::command(async)]
pub fn pick_save(app: AppHandle, title: String, default_name: String, filters: Vec<Filter>) -> Option<String> {
    let mut d = app.dialog().file().set_title(title).set_file_name(default_name);
    for f in &filters {
        let ext: Vec<&str> = f.extensions.iter().map(String::as_str).collect();
        d = d.add_filter(&f.name, &ext);
    }
    let p = d.blocking_save_file().and_then(path_of)?;
    approve(&app, &p);
    Some(p.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rutes_normalitzades() {
        assert_eq!(norm(Path::new("/a/./b/c.md")), PathBuf::from("/a/b/c.md"));
        assert_ne!(norm(Path::new("/a/b/../c.md")), PathBuf::from("/a/c.md"), "«..» no es resol: no pot fer passar una ruta per una altra");
    }
}
