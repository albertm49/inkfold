// Pestanya «Propietats» del panell: les metadades del document (frontmatter), com a Obsidian o Notion.
// Estat, etiquetes i àlies tenen el seu control; la resta de claus es mostren segons el tipus del valor
// (text, número, data, casella, llista o enllaç [[…]]) i es poden afegir, reanomenar i treure.
// Les claus que fa servir Quire Notes per dins (estils de pàgina, fonts bibliogràfiques…) no surten aquí.
import { useMemo, useState } from "react";
import { STATUSES, type Front } from "../lib/doc";
import { t } from "../i18n";
import { useStore } from "../store";
import { Icon } from "./Icon";

const RESERVED = new Set(["title", "status", "tags", "created", "updated", "page", "references", "aliases", "alias", "id"]);
export type PropType = "text" | "number" | "date" | "bool" | "list" | "link";
export const PROP_TYPES: Record<PropType, string> = { text: t("Text"), number: t("Número"), date: t("Data"), bool: t("Casella"), list: t("Llista"), link: t("Enllaç a un document") };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LINK = /^\s*\[\[([^\]]+)\]\]\s*$/;

export function typeOf(v: unknown): PropType | "other" {
  if (typeof v === "boolean") return "bool";
  if (typeof v === "number") return "number";
  if (Array.isArray(v)) return v.every((x) => typeof x !== "object" || x == null) ? "list" : "other";
  if (v instanceof Date) return "date";
  if (typeof v === "string") return LINK.test(v) ? "link" : DATE.test(v.trim()) ? "date" : "text";
  if (v == null) return "text";
  return "other";
}

/** Les propietats pròpies del document (sense les que Quire Notes fa servir per dins). */
export const customProps = (f: Front) => Object.keys(f).filter((k) => !RESERVED.has(k));

const emptyOf = (t: PropType): unknown => (t === "bool" ? false : t === "number" ? 0 : t === "list" ? [] : t === "date" ? new Date().toISOString().slice(0, 10) : t === "link" ? "[[]]" : "");

function ListEditor({ value, onChange, label, prefix = "" }: { value: string[]; onChange: (v: string[]) => void; label: string; prefix?: string }) {
  const [txt, setTxt] = useState<string | null>(null);
  const add = () => {
    const v = (txt ?? "").trim().replace(/^#/, "");
    if (v && !value.includes(v)) onChange([...value, v]);
    setTxt(null);
  };
  return (
    <span className="pv-list">
      {value.map((tag) => (
        <span className="tag" key={tag}>
          {prefix}
          {tag}
          <button type="button" title={t("Treu {x}", { x: prefix + tag })} aria-label={t("Treu {x}", { x: prefix + tag })} onClick={() => onChange(value.filter((x) => x !== tag))}>
            ×
          </button>
        </span>
      ))}
      {txt == null ? (
        <button type="button" className="tag-add" title={t("Afegeix a {label}", { label })} aria-label={t("Afegeix a {label}", { label })} onClick={() => setTxt("")}>
          <Icon name="plus" />
        </button>
      ) : (
        <input
          className="tag-input"
          autoFocus
          value={txt}
          aria-label={t("Valor nou de {label}", { label })}
          onChange={(e) => setTxt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") add();
            if (e.key === "Escape") setTxt(null);
          }}
          onBlur={add}
        />
      )}
    </span>
  );
}

function Value({ k, v, onChange, suggestions }: { k: string; v: unknown; onChange: (v: unknown) => void; suggestions: string[] }) {
  const ty = typeOf(v);
  const listId = `pv-sug-${k.replace(/\W/g, "_")}`;
  if (ty === "bool") return <input type="checkbox" checked={!!v} aria-label={k} onChange={(e) => onChange(e.target.checked)} />;
  if (ty === "number")
    return (
      <input
        type="number"
        className="pv-in"
        aria-label={k}
        defaultValue={String(v)}
        onBlur={(e) => {
          const n = parseFloat(e.target.value);
          if (Number.isFinite(n) && n !== v) onChange(n);
        }}
      />
    );
  if (ty === "date") {
    const s = v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim();
    return <input type="date" className="pv-in" aria-label={k} value={s} onChange={(e) => e.target.value && onChange(e.target.value)} />;
  }
  if (ty === "list") return <ListEditor value={(v as unknown[]).map(String)} onChange={onChange} label={k} />;
  if (ty === "link") {
    const target = LINK.exec(String(v))?.[1].split("|")[0].trim() ?? "";
    return (
      <span className="pv-link">
        {target && (
          <button type="button" className="wikilink-chip" title={t("Obre «{target}»", { target })} onClick={() => void useStore.getState().followLink(target)}>
            {target}
          </button>
        )}
        <input
          className="pv-in"
          aria-label={t("{k}: nom del document enllaçat", { k })}
          defaultValue={target}
          key={target}
          placeholder={t("Nom del document")}
          list={listId}
          onBlur={(e) => {
            const n = e.target.value.trim();
            if (n !== target) onChange(`[[${n}]]`);
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        />
        <datalist id={listId}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </span>
    );
  }
  if (ty === "other") return <span className="hint">{t("Un valor compost: edita'l al fitxer.")}</span>;
  return (
    <>
      <input
        className="pv-in"
        aria-label={k}
        defaultValue={String(v ?? "")}
        key={String(v ?? "")}
        list={listId}
        onBlur={(e) => e.target.value !== String(v ?? "") && onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
      <datalist id={listId}>
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </>
  );
}

export function PropsTab({ front, onChange }: { front: Front; onChange: (patch: Partial<Front>) => void }) {
  const idx = useStore((s) => s.links);
  const [adding, setAdding] = useState<{ name: string; type: PropType } | null>(null);
  const [renaming, setRenaming] = useState<{ from: string; to: string } | null>(null);
  const keys = customProps(front);
  const status = typeof front.status === "string" ? front.status : "idea";
  const tags = Array.isArray(front.tags) ? front.tags.map(String) : [];
  const aliases = Array.isArray(front.aliases) ? front.aliases.map(String) : typeof front.aliases === "string" ? [front.aliases] : [];

  /** Valors que ja té aquesta propietat en altres documents (per suggerir-los), i noms de propietats existents. */
  const known = useMemo(() => {
    const vals = new Map<string, Set<string>>();
    for (const d of idx?.docs ?? [])
      for (const [k, v] of Object.entries(d.props)) {
        if (RESERVED.has(k)) continue;
        if (!vals.has(k)) vals.set(k, new Set());
        if (typeof v === "string" && v.length < 80) vals.get(k)!.add(LINK.exec(v)?.[1] ?? v);
      }
    return vals;
  }, [idx]);
  const docNames = useMemo(() => (idx?.docs ?? []).map((d) => d.name), [idx]);

  /** Reanomena una clau conservant l'ordre de les altres. */
  const renameKey = (from: string, to: string) => {
    to = to.trim();
    if (!to || to === from || to in front || RESERVED.has(to)) return;
    const next: Front = {};
    for (const [k, v] of Object.entries(front)) next[k === from ? to : k] = v;
    const patch: Partial<Front> = {};
    for (const k of Object.keys(front)) patch[k] = undefined;
    onChange({ ...patch, ...next });
  };

  return (
    <div className="propstab">
      <div className="pt-row">
        <span className="pt-k">{t("Estat")}</span>
        <select value={status} onChange={(e) => onChange({ status: e.target.value })} aria-label={t("Estat")}>
          {[...new Set([...STATUSES, status])].map((s) => (
            <option key={s} value={s}>
              {t(s).charAt(0).toUpperCase() + t(s).slice(1)}
            </option>
          ))}
        </select>
      </div>
      <div className="pt-row">
        <span className="pt-k">{t("Etiquetes")}</span>
        <ListEditor value={tags} onChange={(v) => onChange({ tags: v })} label={t("les etiquetes")} prefix="#" />
      </div>
      <div className="pt-row">
        <span className="pt-k" title={t("Altres noms amb què pots enllaçar aquest document")}>
          {t("Àlies")}
        </span>
        <ListEditor value={aliases} onChange={(v) => onChange({ aliases: v.length ? v : undefined })} label={t("els àlies")} />
      </div>
      {(front.created || front.updated) && (
        <div className="pt-row muted">
          <span className="pt-k">{t("Dates")}</span>
          <span className="pt-dates">
            {front.created && <span>{t("Creat {d}", { d: String(front.created).replace("T", " ") })}</span>}
            {front.updated && <span>{t("Modificat {d}", { d: String(front.updated).replace("T", " ") })}</span>}
          </span>
        </div>
      )}

      <h3 className="psec">{t("Propietats pròpies")}</h3>
      {!keys.length && !adding && <p className="hint">{t("Afegeix les dades que vulguis seguir en aquest document: autor, data límit, client, llegit…")}</p>}
      {keys.map((k) => (
        <div className="pt-row" key={k}>
          {renaming?.from === k ? (
            <input
              className="pt-k pt-kin"
              autoFocus
              value={renaming.to}
              aria-label={t("Nom nou de la propietat {k}", { k })}
              onChange={(e) => setRenaming({ from: k, to: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  renameKey(k, renaming.to);
                  setRenaming(null);
                }
                if (e.key === "Escape") setRenaming(null);
              }}
              onBlur={() => {
                renameKey(k, renaming.to);
                setRenaming(null);
              }}
            />
          ) : (
            <button type="button" className="pt-k pt-kbtn" title={t("{k} · {type} · clic per reanomenar", { k, type: PROP_TYPES[typeOf(front[k]) as PropType] ?? t("Valor compost") })} onClick={() => setRenaming({ from: k, to: k })}>
              {k}
            </button>
          )}
          <span className="pt-v">
            <Value k={k} v={front[k]} onChange={(v) => onChange({ [k]: v })} suggestions={typeOf(front[k]) === "link" ? docNames : [...(known.get(k) ?? [])]} />
          </span>
          <button type="button" className="pt-del" title={t("Treu la propietat {k}", { k })} aria-label={t("Treu la propietat {k}", { k })} onClick={() => onChange({ [k]: undefined })}>
            <Icon name="x" />
          </button>
        </div>
      ))}

      {adding ? (
        <div className="pt-add">
          <input
            autoFocus
            value={adding.name}
            placeholder={t("Nom (per exemple, autor)")}
            aria-label={t("Nom de la propietat nova")}
            list="pt-known-keys"
            onChange={(e) => setAdding({ ...adding, name: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Escape") setAdding(null);
              if (e.key === "Enter" && adding.name.trim() && !(adding.name.trim() in front) && !RESERVED.has(adding.name.trim())) {
                onChange({ [adding.name.trim()]: emptyOf(adding.type) });
                setAdding(null);
              }
            }}
          />
          <datalist id="pt-known-keys">
            {[...known.keys()].filter((k) => !(k in front)).map((k) => (
              <option key={k} value={k} />
            ))}
          </datalist>
          <select value={adding.type} aria-label={t("Tipus de la propietat")} onChange={(e) => setAdding({ ...adding, type: e.target.value as PropType })}>
            {(Object.keys(PROP_TYPES) as PropType[]).map((pt) => (
              <option key={pt} value={pt}>
                {PROP_TYPES[pt]}
              </option>
            ))}
          </select>
          <div className="pt-add-btns">
            <button className="btn ghost" onClick={() => setAdding(null)}>
              {t("Cancel·la")}
            </button>
            <button
              className="btn"
              disabled={!adding.name.trim() || adding.name.trim() in front || RESERVED.has(adding.name.trim())}
              onClick={() => {
                onChange({ [adding.name.trim()]: emptyOf(adding.type) });
                setAdding(null);
              }}
            >
              {t("Afegeix")}
            </button>
          </div>
          {(adding.name.trim() in front || RESERVED.has(adding.name.trim())) && <span className="hint">{t("Aquest nom ja és en ús.")}</span>}
        </div>
      ) : (
        <button className="btn ghost pt-new" onClick={() => setAdding({ name: "", type: "text" })}>
          <Icon name="plus" /> {t("Afegeix una propietat")}
        </button>
      )}
      <p className="disclaim">{t("Les propietats es desen a l'inici del fitxer (frontmatter YAML), com a Obsidian. Les que són enllaços [[…]] també surten als backlinks i al graf.")}</p>
    </div>
  );
}
