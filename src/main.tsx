import "./lib/migrate";
import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/literata/wght.css";
import "@fontsource-variable/literata/wght-italic.css";
import "@fontsource-variable/instrument-sans/wght.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource-variable/source-serif-4/wght.css";
import "@fontsource-variable/source-serif-4/wght-italic.css";
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/inter/wght-italic.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/400-italic.css";
import "@fontsource/ibm-plex-sans/600.css";
import "./styles.css";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { SpeakerWindow } from "./components/SpeakerWindow";
import { injectPageCss } from "./lib/pageCss";
import { currentLang } from "./i18n";

injectPageCss();
document.documentElement.lang = currentLang();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary className="crash-root">{location.hash === "#speaker" ? <SpeakerWindow /> : <App />}</ErrorBoundary>
  </React.StrictMode>,
);
