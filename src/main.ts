import "./style.css";
import { createGame } from "./app/create-game";
import { declareWar } from "./sim/war-state";
import { getAdjacentNationPairs } from "./sim/world-cache";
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
  // Development scenario: "?scenario=war" starts with several wars so war displays can be checked quickly.
  const wantsWarScenario = import.meta.env.DEV && new URLSearchParams(window.location.search).get("scenario") === "war";
  createGame(appRoot, {
    preset,
    onWorldReady: wantsWarScenario
      ? (world) => window.setTimeout(() => {
          // Neighbouring pairs so the fronts have districts to touch.
          const used = new Set<string>();
          for (const [a, b] of getAdjacentNationPairs(world)) {
            if (used.size >= 8) break;
            if (used.has(a) || used.has(b)) continue;
            used.add(a); used.add(b);
            declareWar(world.wars, a, b, world.time.fastTick);
          }
        }, 4000)
      : undefined,
  });
}
