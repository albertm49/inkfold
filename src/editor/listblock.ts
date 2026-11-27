// Blocs generats (índex, bibliografia): són àtoms, sense posicions a dins, però s'han de poder
// partir entre fulls com una llista. La vista Pàgina en mesura els elements (`li`) i, quan un
// tros passa al full següent, aquí s'hi posa l'espai directament al DOM del bloc (abans del `li`
// que comença el full), sense tocar el document.

export type ListView = { getPos: () => number | undefined; dom: HTMLElement; render: () => void };

const views = new Set<ListView>();
type Cut = { pos: number; k: number; height: number; dx?: number; dy?: number };
let cuts: Cut[] = [];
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
  const lis = [...v.dom.querySelectorAll<HTMLElement>("li")];
  for (const li of lis) {
    li.classList.remove("pg-off");
    li.style.removeProperty("position");
    li.style.removeProperty("left");
    li.style.removeProperty("top");
  }
  const mine = cuts.filter((c) => c.pos === pos).sort((a, b) => a.k - b.k);
  mine.forEach((c, n) => {
    if (!lis[c.k]) return;
    const sp = document.createElement("div");
    sp.className = "pg-split";
    sp.style.height = `${c.height}px`;
    lis[c.k].prepend(sp);
    // Columnes de diari: les entrades que passen de columna s'hi desplacen.
    if (c.dx || c.dy) {
      const end = n + 1 < mine.length ? mine[n + 1].k : lis.length;
      for (let k = c.k; k < end; k++) {
        lis[k].classList.add("pg-off");
        lis[k].style.position = "relative";
        lis[k].style.left = `${c.dx ?? 0}px`;
        lis[k].style.top = `${c.dy ?? 0}px`;
      }
    }
  });
}

/** La vista Pàgina hi passa els talls de tots els blocs generats; la vista Flux, una llista buida. */
export function setListCuts(next: Cut[]) {
  const s = next.map((c) => `${c.pos}:${c.k}:${c.height.toFixed(2)}:${c.dx ?? 0}:${c.dy ?? 0}`).join("|");
  if (s === sig) return;
  sig = s;
  cuts = next;
  for (const v of views) applyCuts(v);
}

export function renderLists() {
  for (const v of views) v.render();
}
