// Blocs generats (índex, bibliografia): són àtoms, sense posicions a dins, però s'han de poder
// partir entre fulls com una llista. La vista Pàgina en mesura els elements (`li`) i, quan un
// tros passa al full següent, aquí s'hi posa l'espai directament al DOM del bloc (abans del `li`
// que comença el full), sense tocar el document.

export type ListView = { getPos: () => number | undefined; dom: HTMLElement; render: () => void };

const views = new Set<ListView>();
let cuts: { pos: number; k: number; height: number }[] = [];
let sig = "";

export function registerList(v: ListView) {
  views.add(v);
  return () => views.delete(v);
}

/** Torna a posar els talls d'aquest bloc (després de refer-ne el contingut, per exemple). */
export function applyCuts(v: ListView) {
  v.dom.querySelectorAll(":scope .pg-split").forEach((x) => x.remove());
  let pos: number | undefined;
  try {
    pos = v.getPos();
  } catch {
    return;
  }
  if (pos == null) return;
  const lis = v.dom.querySelectorAll<HTMLElement>("li");
  for (const c of cuts) {
    if (c.pos !== pos || !lis[c.k]) continue;
    const sp = document.createElement("div");
    sp.className = "pg-split";
    sp.style.height = `${c.height}px`;
    lis[c.k].prepend(sp);
  }
}

/** La vista Pàgina hi passa els talls de tots els blocs generats; la vista Flux, una llista buida. */
export function setListCuts(next: { pos: number; k: number; height: number }[]) {
  const s = next.map((c) => `${c.pos}:${c.k}:${c.height.toFixed(2)}`).join("|");
  if (s === sig) return;
  sig = s;
  cuts = next;
  for (const v of views) applyCuts(v);
}

export function renderLists() {
  for (const v of views) v.render();
}
