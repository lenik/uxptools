import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, HashRouter } from "react-router-dom";
import App from "./App";
import { LocaleProvider } from "./i18n/LocaleContext";
import { ThemeProvider } from "./theme/ThemeContext";
import "./styles/global.css";

// Electron loadFile uses file://…/index.html — BrowserRouter would treat the
// filesystem path as the route (/C:/Users/… or /C:/ports). HashRouter is safe.
const w = window as unknown as { uxpDesktop?: unknown };
const Router = w.uxpDesktop ? HashRouter : BrowserRouter;

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Router>
      <ThemeProvider>
        <LocaleProvider>
          <App />
        </LocaleProvider>
      </ThemeProvider>
    </Router>
  </React.StrictMode>,
);
