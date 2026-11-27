//! Comptagotes: agafa un color de qualsevol lloc de la pantalla.
//! A macOS fa servir la lupa del sistema (NSColorSampler), que no demana cap permís.

/// Torna el color triat en `#rrggbb` (sRGB), o `None` si l'usuari cancel·la.
#[cfg(target_os = "macos")]
pub fn sample(done: impl FnOnce(Option<String>) + Send + 'static) {
    use block2::RcBlock;
    use objc2_app_kit::{NSColor, NSColorSampler, NSColorSpace};
    use std::sync::Mutex;

    let done = Mutex::new(Some(done));
    let handler = RcBlock::new(move |c: *mut NSColor| {
        // SAFETY: AppKit ens passa un NSColor vàlid o nul.
        let hex = unsafe { c.as_ref() }
            .and_then(|c| c.colorUsingColorSpace(&NSColorSpace::sRGBColorSpace()))
            .map(|c| {
                let ch = |v: f64| (v.clamp(0.0, 1.0) * 255.0).round() as u8;
                format!("#{:02x}{:02x}{:02x}", ch(c.redComponent() as f64), ch(c.greenComponent() as f64), ch(c.blueComponent() as f64))
            });
        if let Some(f) = done.lock().ok().and_then(|mut g| g.take()) {
            f(hex);
        }
    });
    let sampler = NSColorSampler::new();
    // SAFETY: es crida des del fil principal (vegeu `pick_screen_color`).
    unsafe { sampler.showSamplerWithSelectionHandler(&handler) };
}
