import "./style.css";
import { createGame } from "./app/create-game";
import { tr, type MessageKey } from "./app/i18n";

const appRoot = document.getElementById("app");
if (!appRoot) {
  throw new Error("Missing #app root element");
}

// Localize the static start screen.
for (const element of appRoot.querySelectorAll<HTMLElement>("[data-i18n]")) element.textContent = tr(element.dataset.i18n as MessageKey);

const preset = new URLSearchParams(window.location.search).get("map");
if (preset === "japan-scale" || preset === "world-map") {
  appRoot.replaceChildren();
  createGame(appRoot, { preset });
}
