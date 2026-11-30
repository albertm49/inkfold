// Totes les dreceres de teclat en un sol lloc (menú ⋯ i paleta d'ordres).
import { useStore } from "../store";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { t } from "../i18n";

const MOD = /Mac/i.test(navigator.userAgent) ? "⌘" : "Ctrl+";
const k = (s: string) => s.replace(/⌘/g, MOD);

const GROUPS: [string, [string, string][]][] = [
  [
    t("General"),
    [
      ["⌘K", t("Totes les ordres i documents")],
      ["⌘N", t("Document nou")],
      ["⌘J", t("Nota ràpida des de qualsevol lloc")],
      ["⌘⇧F", t("Cerca a la carpeta")],
      ["⌘⇧G", t("Graf de la biblioteca")],
      ["⌘O", t("Obre un document (Markdown, Word o PowerPoint)")],
      ["[[", t("Enllaça a un altre document")],
      ["⌘S", t("Desa ara (es desa sol igualment)")],
      ["⌘.", t("Mode enfocament")],
      ["⌘⌥I", t("Mostra o amaga el panell de format i pàgina")],
      ["⌘P", t("Exporta (PDF, HTML, Markdown)")],
    ],
  ],
  [
    t("Escriure"),
    [
      ["/", t("Insereix un bloc (a l'inici d'una línia buida)")],
      ["/taula 3 4", t("Taula de 3 columnes i 4 files")],
      ["⌘↵", t("Salt de pàgina")],
      ["⌘⌥F", t("Nota al peu on hi ha el cursor")],
      ["⌘V", t("Amb una imatge copiada, l'enganxa (també pots arrossegar-la)")],
      ["⌘B · ⌘I", t("Negreta · cursiva")],
      ["⌘⇧L · ⌘⇧E · ⌘⇧R · ⌘⇧J", t("Alinea: esquerra · centre · dreta · justificat")],
      ["Tab", t("Dins d'una taula, cel·la següent (a l'última, fila nova)")],
    ],
  ],
  [
    t("Presentacions"),
    [
      ["⌘↵ · ⌘⇧↵", t("Presenta des d'aquí · des del principi")],
      [t("→ · espai · clic"), t("Diapositiva següent (presentant)")],
      ["←", t("Diapositiva anterior (presentant)")],
      ["N · S · Esc", t("Notes · vista de l'orador (diapositiva següent, notes i temps) · surt (presentant)")],
      ["↑ ↓", t("A la llista de miniatures, canvia de diapositiva")],
      ["⌥↑ ⌥↓", t("Mou la diapositiva amunt o avall")],
      ["⌘D · ⌫ · ↵", t("Duplica · esborra · diapositiva nova (a la llista)")],
      ["⌘C · ⌘X · ⌘V", t("Copia · retalla · enganxa diapositives (a la llista)")],
      ["⌘Z · ⌘⇧Z", t("Desfà · refà (fora del text: diapositives, dissenys i caixes)")],
    ],
  ],
  [
    t("Vista Pàgina"),
    [
      [t("Doble clic"), t("A un espai buit del full: escriu-hi una nota lliure")],
      ["Esc", t("Surt de la nota lliure o tanca un diàleg")],
    ],
  ],
];

export function Shortcuts() {
  const close = () => useStore.setState({ shortcuts: false });
  return (
    <Dialog className="modal shortcuts" labelledBy="kbTitle" onClose={close}>
      <button className="xbtn" title={t("Tanca")} aria-label={t("Tanca")} onClick={close}>
        <Icon name="x" />
      </button>
      <h2 id="kbTitle">{t("Dreceres de teclat")}</h2>
      <div className="kb-groups">
        {GROUPS.map(([g, rows]) => (
          <section key={g}>
            <h3>{g}</h3>
            <dl>
              {rows.map(([key, what]) => (
                <div key={key} className="kb-row">
                  <dt>
                    {k(key)
                      .split(" · ")
                      .map((x) => (
                        <span key={x} className="kbd">
                          {x}
                        </span>
                      ))}
                  </dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
