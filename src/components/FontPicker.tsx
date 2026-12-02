// Desplegable de tipografies, agrupades, amb les importades i l'opció d'importar-ne de Google Fonts.
import { BUILTIN, useFonts, type FontInfo } from "../lib/fonts";
import { useStore } from "../store";
import { t } from "../i18n";

const GOOGLE = "\u0000google";
const BUILT = new Set(BUILTIN.map((f) => f.name));

export function FontPicker({ value, label, onChange }: { value: string; label: string; onChange: (name: string) => void }) {
  const fonts = useFonts();
  const known = new Set(fonts.map((f) => f.name));
  const group = (title: string, list: FontInfo[]) =>
    list.length > 0 && (
      <optgroup label={title}>
        {list.map((f) => (
          <option key={f.name} value={f.name}>
            {f.note ? `${f.name} (${f.note})` : f.name}
          </option>
        ))}
      </optgroup>
    );
  const custom = fonts.filter((f) => !BUILT.has(f.name));
  const inc = fonts.filter((f) => BUILT.has(f.name));
  return (
    <select
      value={value}
      aria-label={label}
      onChange={(e) => {
        if (e.target.value === GOOGLE) useStore.setState({ fontsOpen: true });
        else onChange(e.target.value);
      }}
    >
      {!known.has(value) && <option value={value}>{t("{name} (no instal·lada en aquesta biblioteca)", { name: value })}</option>}
      {group(t("Equivalents de Word"), inc.filter((f) => f.word))}
      {group(t("Amb serifa"), inc.filter((f) => !f.word && f.cat === "serif"))}
      {group(t("Sense serifa"), inc.filter((f) => !f.word && f.cat === "sans"))}
      {group(t("Per a títols"), inc.filter((f) => !f.word && f.cat === "display"))}
      {group(t("Importades"), custom)}
      <option value={GOOGLE}>{t("Més tipografies de Google Fonts…")}</option>
    </select>
  );
}
