// Diari: una nota per dia («Diari/2026/2026-12-02.md»). Es reconeixen per la propietat `diari: 2026-12-02`
// (no pel nom de la carpeta), de manera que es poden moure o canviar de nom sense perdre'ls.
import { api } from "./api";
import { newDocContent } from "./doc";
import type { LinkIndex } from "./links";
import { locale, t } from "../i18n";

export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function dayTitle(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const s = new Date(y, m - 1, d).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Les notes del diari de la biblioteca: data → ruta. */
export function diaryEntries(idx: LinkIndex | null): Map<string, string> {
  const m = new Map<string, string>();
  for (const d of idx?.docs ?? []) {
    const v = d.props.diari;
    const iso = typeof v === "string" ? v : v instanceof Date ? isoDay(v) : null;
    if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) && !m.has(iso)) m.set(iso, d.path);
  }
  return m;
}

export function dayTemplate(iso: string) {
  return newDocContent(dayTitle(iso), `## ${t("Tasques")}\n\n- [ ] ${t("Primera tasca")}\n\n## ${t("Notes")}\n\n`, { diari: iso, tags: [t("diari")] });
}

/** Ruta de la nota d'un dia: la que ja existeix o una de nova. */
export async function ensureDay(iso: string, idx: LinkIndex | null): Promise<{ path: string; created: boolean }> {
  const have = diaryEntries(idx).get(iso);
  if (have) return { path: have, created: false };
  const path = await api.createDoc(`${t("Diari")}/${iso.slice(0, 4)}`, iso, dayTemplate(iso));
  return { path, created: true };
}

/** Les setmanes d'un mes per al calendari (de dilluns a diumenge); `null` per als dies d'un altre mes. */
export function monthGrid(year: number, month: number): (string | null)[][] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => isoDay(new Date(year, month, i + 1)))];
  while (cells.length % 7) cells.push(null);
  const out: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) out.push(cells.slice(i, i + 7));
  return out;
}
