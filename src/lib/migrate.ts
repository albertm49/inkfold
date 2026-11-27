// Preferències de quan l'app es deia Quire: les claus `quire.*` del localStorage passen a `inkfold.*`.
// S'importa la primera de totes (a main.tsx), abans que cap mòdul llegeixi les preferències.
try {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (!k?.startsWith("quire.")) continue;
    const nk = "inkfold." + k.slice(6);
    if (localStorage.getItem(nk) == null) localStorage.setItem(nk, localStorage.getItem(k) ?? "");
    localStorage.removeItem(k);
  }
} catch {
  /* sense localStorage: res a migrar */
}
