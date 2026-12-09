// Renders the fixed top bar: world date, pause and speed controls, drawer launcher, help and immersive toggle.
import { getSeason } from "../sim/seasons";
import { decreaseSpeed, getSpeedMultiplier, increaseSpeed, type SimClock, type SimTime } from "../sim/time";
import type { WorldTension } from "../sim/world-tension";
import type { TechEra } from "../sim/tech-era";
import type { ClimateEra } from "../sim/climate";
import { formatLocalizedDate, getHudKeyLines, getUiLanguage, tr } from "./i18n";

/** Handles returned by the top bar. */
export interface TopBar {
  /** Element that hosts extra controls, such as the immersive toggle. */
  element: HTMLElement;
  /** Refreshes the date, pause and speed readouts. */
  update: (time: SimTime, clock: SimClock) => void;
  /** Refreshes the world tension gauge. */
  setTension: (tension: WorldTension) => void;
  /** Shows the two blocs of a great war, or hides the readout when text is empty. */
  setBlocs: (text: string) => void;
  /** Refreshes the technological age badge. */
  setTechEra: (era: TechEra) => void;
  /** Shows the cold or warm climate era, or hides the badge in a temperate era. */
  setClimate: (era: ClimateEra) => void;
}

/**
 * Builds the top bar and attaches it to the page.
 *
 * @param root Element that receives the bar.
 * @param clock Clock the pause and speed buttons control.
 * @param toggleDrawer Opens or closes the diplomacy and research drawer.
 * @returns The bar element and its per-frame updater.
 */
export function attachTopBar(root: HTMLElement, clock: SimClock, toggleDrawer: () => void): TopBar {
  const bar = document.createElement("header");
  bar.className = "top-bar";
  const date = Object.assign(document.createElement("strong"), { className: "top-bar-date" });
  const pause = document.createElement("button");
  pause.type = "button";
  const slower = Object.assign(document.createElement("button"), { type: "button", textContent: "−", title: tr("tbSlower") });
  const faster = Object.assign(document.createElement("button"), { type: "button", textContent: "+", title: tr("tbFaster") });
  const speed = Object.assign(document.createElement("span"), { className: "top-bar-speed", title: tr("tbSpeed") });
  const group = document.createElement("div");
  group.className = "top-bar-group";
  group.append(slower, speed, faster);
  const spacer = Object.assign(document.createElement("span"), { className: "top-bar-spacer" });
  const drawer = Object.assign(document.createElement("button"), { type: "button", className: "top-bar-drawer", innerHTML: `${tr("tbDrawer")} <kbd>I</kbd>` });
  drawer.addEventListener("click", toggleDrawer);
  const helpPanel = document.createElement("div");
  helpPanel.className = "top-bar-help";
  helpPanel.hidden = true;
  helpPanel.append(Object.assign(document.createElement("h3"), { textContent: tr("tbHelpTitle") }), ...getHudKeyLines(getUiLanguage()).map((line) => Object.assign(document.createElement("p"), { textContent: line })));
  const help = Object.assign(document.createElement("button"), { type: "button", textContent: "?", title: tr("tbHelp") });
  help.addEventListener("click", () => { helpPanel.hidden = !helpPanel.hidden; });
  pause.addEventListener("click", () => { clock.paused = !clock.paused; });
  slower.addEventListener("click", () => { decreaseSpeed(clock); });
  faster.addEventListener("click", () => { increaseSpeed(clock); });
  const tension = Object.assign(document.createElement("span"), { className: "top-bar-tension" });
  const tensionFill = Object.assign(document.createElement("i"), { className: "top-bar-tension-fill" });
  const tensionLabel = document.createElement("span");
  tension.append(tensionFill, tensionLabel);
  const blocs = Object.assign(document.createElement("span"), { className: "top-bar-blocs", hidden: true });
  const techEra = Object.assign(document.createElement("span"), { className: "top-bar-tech-era" });
  const climate = Object.assign(document.createElement("span"), { className: "top-bar-climate", hidden: true });
  const season = Object.assign(document.createElement("span"), { className: "top-bar-season" });
  bar.append(date, season, pause, group, tension, blocs, techEra, climate, spacer, drawer, help, helpPanel);
  root.append(bar);
  const BAND_KEYS = { calm: "tenCalm", uneasy: "tenUneasy", warring: "tenWarring", "world-war": "tenWorldWar" } as const;
  const SEASON_KEYS = { spring: "seasonSpring", summer: "seasonSummer", autumn: "seasonAutumn", winter: "seasonWinter" } as const;
  const ERA_KEYS = { dawn: "teDawn", early: "teEarly", industrial: "teIndustrial", mechanized: "teMechanized", modern: "teModern" } as const;
  let lastKey = "";
  let dateText = "";
  let bandText = "";
  const baseTitle = document.title;
  // The tab title mirrors the date and tension so a background tab stays informative.
  const refreshTitle = () => { document.title = [baseTitle, dateText, bandText].filter(Boolean).join(" · "); };
  return {
    element: bar,
    setTension: ({ score, band }) => {
      tensionFill.style.width = `${score}%`;
      tension.dataset.band = band;
      tension.title = tr("tenTitle", score);
      tensionLabel.textContent = tr(BAND_KEYS[band]);
      bandText = tensionLabel.textContent;
      refreshTitle();
    },
    setBlocs: (text) => {
      blocs.hidden = !text;
      blocs.textContent = text;
    },
    setTechEra: (era) => {
      techEra.textContent = tr("techEraBadge", tr(ERA_KEYS[era]));
      techEra.title = tr("techEraTitle");
      document.body.dataset.techEra = era;
    },
    setClimate: (era) => {
      climate.hidden = era === "temperate";
      climate.dataset.climate = era;
      document.body.dataset.climate = era;
      climate.textContent = era === "cold" ? tr("climateCold") : era === "warm" ? tr("climateWarm") : "";
      climate.title = tr("climateTitle");
    },
    update: (time, state) => {
      const key = `${time.fastTick}|${state.paused}|${state.speedIndex}`;
      if (key === lastKey) return;
      lastKey = key;
      const currentSeason = getSeason(time.fastTick);
      season.textContent = tr(SEASON_KEYS[currentSeason]);
      document.body.dataset.season = currentSeason;
      date.textContent = formatLocalizedDate(getUiLanguage(), time.fastTick);
      dateText = date.textContent;
      refreshTitle();
      pause.innerHTML = `${state.paused ? tr("resume") : tr("pause")} <kbd>P</kbd>`;
      pause.classList.toggle("top-bar-paused", Boolean(state.paused));
      speed.textContent = `×${getSpeedMultiplier(state)}`;
    },
  };
}
