// Si una part de la interfície falla en dibuixar-se, mostra un avís en lloc d'una finestra en blanc.
// Els documents són fitxers a disc i es desen mentre s'escriu: un error aquí no els fa perdre.
import { Component, type ReactNode } from "react";
import { t } from "../i18n";

type Props = { children: ReactNode; className?: string; resetKey?: unknown };
type State = { error: Error | null; copied: boolean };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, copied: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    console.error("Quire Notes:", error, info.componentStack);
  }

  componentDidUpdate(prev: Props) {
    // Canviar de document ho torna a provar.
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null, copied: false });
  }

  render() {
    const { error, copied } = this.state;
    if (!error) return this.props.children;
    const detail = `${error.name}: ${error.message}\n${(error.stack ?? "").split("\n").slice(1, 8).join("\n")}`;
    return (
      <div className={`crash ${this.props.className ?? ""}`} role="alert">
        <div className="crash-box">
          <h2>{t("Alguna cosa ha fallat")}</h2>
          <p>{t("Aquesta part de Quire Notes no s'ha pogut mostrar. Els teus documents són a disc i no s'han perdut.")}</p>
          <div className="crash-actions">
            <button className="btn" onClick={() => this.setState({ error: null, copied: false })}>
              {t("Torna-ho a provar")}
            </button>
            <button className="btn ghost" onClick={() => location.reload()}>
              {t("Recarrega l'app")}
            </button>
            <button
              className="btn ghost"
              onClick={() => {
                void navigator.clipboard?.writeText(detail).then(() => this.setState({ copied: true }));
              }}
            >
              {copied ? t("Copiat") : t("Copia l'error")}
            </button>
          </div>
          <details>
            <summary>{t("Detalls per informar de l'error")}</summary>
            <pre>{detail}</pre>
          </details>
        </div>
      </div>
    );
  }
}
