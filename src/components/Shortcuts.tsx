// Totes les dreceres de teclat en un sol lloc (menú ⋯ i paleta d'ordres).
import { useStore } from "../store";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";

const MOD = /Mac/i.test(navigator.userAgent) ? "⌘" : "Ctrl+";
const k = (s: string) => s.replace(/⌘/g, MOD);

const GROUPS: [string, [string, string][]][] = [
  [
    "General",
    [
      ["⌘K", "Totes les ordres i documents"],
      ["⌘N", "Document nou"],
      ["⌘J", "Nota ràpida des de qualsevol lloc"],
      ["⌘⇧F", "Cerca a la carpeta"],
      ["⌘⇧G", "Graf de la biblioteca"],
      ["⌘O", "Obre un document (Markdown, Word o PowerPoint)"],
      ["[[", "Enllaça a un altre document"],
      ["⌘S", "Desa ara (es desa sol igualment)"],
      ["⌘.", "Mode enfocament"],
      ["⌘⌥I", "Mostra o amaga el panell de format i pàgina"],
      ["⌘P", "Exporta (PDF, HTML, Markdown)"],
    ],
  ],
  [
    "Escriure",
    [
      ["/", "Insereix un bloc (a l'inici d'una línia buida)"],
      ["/taula 3 4", "Taula de 3 columnes i 4 files"],
      ["⌘↵", "Salt de pàgina"],
      ["⌘⌥F", "Nota al peu on hi ha el cursor"],
      ["⌘V", "Amb una imatge copiada, l'enganxa (també pots arrossegar-la)"],
      ["⌘B · ⌘I", "Negreta · cursiva"],
      ["⌘⇧L · ⌘⇧E · ⌘⇧R · ⌘⇧J", "Alinea: esquerra · centre · dreta · justificat"],
      ["Tab", "Dins d'una taula, cel·la següent (a l'última, fila nova)"],
    ],
  ],
  [
    "Presentacions",
    [
      ["⌘↵ · ⌘⇧↵", "Presenta des d'aquí · des del principi"],
      ["→ · espai · clic", "Diapositiva següent (presentant)"],
      ["←", "Diapositiva anterior (presentant)"],
      ["N · S · Esc", "Notes · vista de l'orador (diapositiva següent, notes i temps) · surt (presentant)"],
      ["↑ ↓", "A la llista de miniatures, canvia de diapositiva"],
      ["⌥↑ ⌥↓", "Mou la diapositiva amunt o avall"],
      ["⌘D · ⌫ · ↵", "Duplica · esborra · diapositiva nova (a la llista)"],
      ["⌘C · ⌘X · ⌘V", "Copia · retalla · enganxa diapositives (a la llista)"],
      ["⌘Z · ⌘⇧Z", "Desfà · refà (fora del text: diapositives, dissenys i caixes)"],
    ],
  ],
  [
    "Vista Pàgina",
    [
      ["Doble clic", "A un espai buit del full: escriu-hi una nota lliure"],
      ["Esc", "Surt de la nota lliure o tanca un diàleg"],
    ],
  ],
];

export function Shortcuts() {
  const close = () => useStore.setState({ shortcuts: false });
  return (
    <Dialog className="modal shortcuts" labelledBy="kbTitle" onClose={close}>
      <button className="xbtn" title="Tanca" aria-label="Tanca" onClick={close}>
        <Icon name="x" />
      </button>
      <h2 id="kbTitle">Dreceres de teclat</h2>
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
