// Owns the unit display mode (full / calm / hidden) and the "what are these markers" legend on the map controls.
import { tr, type MessageKey } from "./i18n";
import { loadChoicePreference, loadPreference, savePreference, saveChoicePreference } from "./ui-preferences";

/** How map units are shown: all markers with motion, small faint markers without motion, or none. */
export type UnitDisplayMode = "full" | "calm" | "hidden";

const MODES: readonly UnitDisplayMode[] = ["full", "calm", "hidden"];
const MODE_KEY = "unitDisplay";
const LEGEND_OPEN_KEY = "unitLegendOpen";
const MODE_LABEL_KEYS: Readonly<Record<UnitDisplayMode, MessageKey>> = { full: "unitModeFull", calm: "unitModeCalm", hidden: "unitModeHidden" };

let currentMode: UnitDisplayMode = loadChoicePreference(MODE_KEY, MODES, "full");

/**
 * Returns the unit display mode currently chosen by the viewer.
 *
 * @returns The active mode.
 */
export function getUnitDisplayMode(): UnitDisplayMode {
  return currentMode;
}

/** A legend sample: SVG drawn in a -8..8 box plus the message key of its label. */
interface LegendRow {
  shape: string;
  label: MessageKey;
}

const UNIT_DISC = `<circle r="6" fill="#d9a441" stroke="#000" stroke-width="1.5"/>`;

/** Unit marker samples that mirror the sprites drawn by `render/draw/units.ts`. */
const UNIT_ROWS: readonly LegendRow[] = [
  { shape: UNIT_DISC, label: "unitLegendInfantry" },
  { shape: `${UNIT_DISC}<path d="M-4 0H4" stroke="#000" stroke-width="2"/>`, label: "unitLegendTank" },
  { shape: `${UNIT_DISC}<path d="M-3 3L0 -3L3 3Z" fill="none" stroke="#000" stroke-width="1.5"/>`, label: "unitLegendWarship" },
  { shape: `${UNIT_DISC}<path d="M-3 -3H3V3H-3ZM-1.5 0H1.5M0 -1.5V1.5" fill="none" stroke="#000" stroke-width="1.2"/>`, label: "unitLegendTransport" },
];

/** Map symbol samples that mirror `draw/city-capital-icons.ts`, `draw/frontier-markers.ts` and `draw/trade-hub-markers.ts`. */
const SYMBOL_ROWS: readonly LegendRow[] = [
  { shape: `<path d="M0 -7L2 -2.5L7 -2.2L3.2 1L4.4 6L0 3.3L-4.4 6L-3.2 1L-7 -2.2L-2 -2.5Z" fill="#ffd200" stroke="#000" stroke-width="1.2"/>`, label: "symCapital" },
  { shape: `<rect x="-5" y="-5" width="10" height="10" fill="#fff" stroke="#000" stroke-width="1.5"/>`, label: "symCity" },
  { shape: `<path d="M0 -6L6 5H-6Z" fill="#3aa7ff" stroke="#0b2233" stroke-width="1.5"/>`, label: "symPort" },
  { shape: `<path d="M0 -6L5 0L0 6L-5 0Z" fill="#d88a50" stroke="#000" stroke-width="1.2"/>`, label: "symResource" },
  { shape: `<circle r="3" fill="#ff8a2b" stroke="#000" stroke-width="1.2"/>`, label: "symFuel" },
  { shape: `<text y="4" font-size="12" font-style="italic" text-anchor="middle" fill="#e3ead2" stroke="#132237" stroke-width="2" paint-order="stroke">Aa</text>`, label: "symWild" },
  { shape: `<text y="4" font-size="12" text-anchor="middle" fill="#d9a441">▲</text>`, label: "symColony" },
  { shape: `<text y="4" font-size="12" text-anchor="middle" fill="#d9a441">◆</text>`, label: "symPuppet" },
  { shape: `<path d="M-6 3L6 3L3.5 -4H-3.5Z" fill="#d9a441" stroke="#000" stroke-width="1.5"/>`, label: "symExpedition" },
  { shape: `<circle r="6.5" fill="none" stroke="#d9a441" stroke-width="2"/><path d="M-3.5 -3.5L3.5 3.5M3.5 -3.5L-3.5 3.5" stroke="#fff" stroke-width="1.5"/>`, label: "symSeaBattle" },
  { shape: `<path d="M-5 -5L5 5M5 -5L-5 5" stroke="#d8342b" stroke-width="2.5"/>`, label: "symPirate" },
  { shape: `<circle r="6.5" fill="none" stroke="#ffd35a" stroke-width="2.5"/>`, label: "symTradeHub" },
];

/** History overlay samples that mirror the overlays of `draw/frontier-markers.ts`. */
const HISTORY_ROWS: readonly LegendRow[] = [
  { shape: `<circle r="6.5" fill="none" stroke="#d8342b" stroke-width="1.5"/><path d="M-5 -5L5 5M5 -5L-5 5" stroke="#ffd35a" stroke-width="2.5"/>`, label: "symFamousBattle" },
  { shape: `<path d="M-8 0H-3M3 0H8" stroke="#d8342b" stroke-width="2.5"/>`, label: "symArmsRace" },
  { shape: `<path d="M-8 0H5" stroke="#ffe08a" stroke-width="2"/><path d="M8 0L3 -3.5V3.5Z" fill="#ffe08a"/>`, label: "symPilgrim" },
  { shape: `<path d="M-8 0H8" stroke="#101820" stroke-width="6" opacity="0.7"/><path d="M-8 0H8" stroke="#d8342b" stroke-width="2.5"/>`, label: "symRivalry" },
  { shape: `<path d="M-8 0H8" stroke="#3fbf6a" stroke-width="2" opacity="0.8"/>`, label: "symAllianceLine" },
  { shape: `<path d="M0 -7V7" stroke="#c4c8ce" stroke-width="5"/>`, label: "symGreatWall" },
  { shape: `<polygon points="0,-5.5 5.5,0 0,5.5 -5.5,0" fill="#f29b38" stroke="#3a2a1a" stroke-width="1.2"/>`, label: "symBorderMarket" },
  { shape: `<rect x="-7" y="-2.5" width="14" height="5" fill="#b08a5a" stroke="#3a2a1a" stroke-width="1.2"/>`, label: "symBridge" },
  { shape: `<circle r="4.5" fill="#ffffff" stroke="#3a2a1a" stroke-width="1.5"/>`, label: "symMonastery" },
  { shape: `<polygon points="0,-5 -5,5 5,5" fill="#fff2a0" stroke="#3a2a1a" stroke-width="1.2"/>`, label: "symLighthouse" },
  { shape: `<rect x="-5" y="-5" width="10" height="10" fill="#3a2a1a" stroke="#f0e6d2" stroke-width="1.5"/>`, label: "symBorderFort" },
  { shape: `<path d="M0 -5L5 0L0 5L-5 0Z" fill="#ffd35a" stroke="#6b4a00" stroke-width="1.5"/>`, label: "symRelic" },
  { shape: `<path d="M-8 0H8" stroke="#e08ac8" stroke-width="2" opacity="0.8"/>`, label: "symMarriageLine" },
  { shape: `<path d="M-6 0H6" stroke="#5fd8e8" stroke-width="1.5"/><circle cx="-6" r="2.5" fill="none" stroke="#5fd8e8"/><circle cx="6" r="2.5" fill="none" stroke="#5fd8e8"/>`, label: "symSisterCities" },
  { shape: `<path d="M-8 0H8" stroke="#c9a66b" stroke-width="1.5"/>`, label: "symRoyalRoad" },
  { shape: `<path d="M-8 0H8" stroke="#ffd35a" stroke-width="2" opacity="0.7"/>`, label: "symTradeLine" },
  { shape: `<path d="M0 -7L2 -2.5L7 -2.2L3.2 1L4.4 6L0 3.3L-4.4 6L-3.2 1L-7 -2.2L-2 -2.5Z" fill="none" stroke="#fff" stroke-width="1.5"/>`, label: "symOldCapital" },
  { shape: `<circle r="5" fill="none" stroke="#c0504d" stroke-width="2"/>`, label: "symPeakGhost" },
  { shape: `<circle r="6.5" fill="none" stroke="#ff3b2a" stroke-width="2.5"/>`, label: "symUnrestRing" },
];

/** Event mark samples that mirror the one-year marks of `draw/frontier-markers.ts`. */
const EVENT_ROWS: readonly LegendRow[] = [
  { shape: `<path d="M0 -7V-3M0 3V7M-7 0H-3M3 0H7M-5 -5L-2 -2M2 2L5 5M5 -5L2 -2M-2 2L-5 5" stroke="#b04aff" stroke-width="2"/>`, label: "symCoup" },
  { shape: `<circle r="4" fill="none" stroke="#fff" stroke-width="1.5"/><circle r="7" fill="none" stroke="#fff" stroke-width="1.5"/>`, label: "symResistance" },
  { shape: `<circle r="6" fill="none" stroke="#9a6a2a" stroke-width="2"/><path d="M-4 -4L4 4M4 -4L-4 4" stroke="#9a6a2a" stroke-width="2"/>`, label: "symFamine" },
  { shape: `<path d="M-7 -5L-2 -1L-4 2L2 3L7 6" stroke="#4a3a2a" stroke-width="2" fill="none"/>`, label: "symQuake" },
  { shape: `<path d="M-7 -4Q-3.5 -8 0 -4T7 -4M-7 1Q-3.5 -3 0 1T7 1M-7 6Q-3.5 2 0 6T7 6" stroke="#3a9bff" stroke-width="2" fill="none"/>`, label: "symFlood" },
  { shape: `<circle r="7" fill="#ff7a1a" opacity="0.7"/><circle r="3.5" fill="#ffd35a"/>`, label: "symFire" },
  { shape: `<path d="M-7 3L6 -3M6 -3L1 -4M6 -3L2 1" stroke="#ff4a3a" stroke-width="2" fill="none"/>`, label: "symRaid" },
  { shape: `<path d="M-7 3L6 -3M6 -3L1 -4M6 -3L2 1" stroke="#7ad03a" stroke-width="2" fill="none"/>`, label: "symPlague" },
  { shape: `<path d="M-7 3L6 -3M6 -3L1 -4M6 -3L2 1" stroke="#4aa8ff" stroke-width="2" fill="none"/>`, label: "symMove" },
  { shape: `<circle cx="-5" r="3" fill="none" stroke="#fff" stroke-width="1.5"/><circle cx="5" r="3" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M-2 0H2" stroke="#fff"/>`, label: "symTreaty" },
  { shape: `<circle r="6.5" fill="none" stroke="#ffd35a" stroke-width="2.5"/><circle r="3" fill="none" stroke="#ffd35a" stroke-width="2"/>`, label: "symFreeCity" },
];

/**
 * Builds the legend markup for one group of samples.
 *
 * @param rows Samples to list.
 * @returns HTML of the sample rows.
 */
function buildRowsHtml(rows: readonly LegendRow[]): string {
  return rows
    .map(({ shape, label }) => `<span class="map-legend-item"><svg width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true">${shape}</svg>${tr(label)}</span>`)
    .join("");
}

/**
 * Builds the legend markup explaining unit markers and map symbols.
 *
 * @returns HTML for the legend body.
 */
function buildLegendHtml(): string {
  const section = (title: MessageKey, body: string): string => `<details class="legend-section"><summary>${tr(title)}</summary>${body}</details>`;
  return section("unitLegendUnits", `${buildRowsHtml(UNIT_ROWS)}<p>${tr("unitLegendHelp")}</p>`) +
    section("unitLegendSymbols", buildRowsHtml(SYMBOL_ROWS)) +
    section("legendHistory", buildRowsHtml(HISTORY_ROWS)) +
    section("legendEvents", `${buildRowsHtml(EVENT_ROWS)}<p>${tr("legendEventsHelp")}</p>`);
}

/**
 * Adds the unit display selector to the display settings and the unit legend below the map legend.
 *
 * @param controls The map controls element.
 * @param onChange Called after the mode changes so the caller can redraw the units.
 */
export function attachUnitDisplayOptions(controls: HTMLElement, onChange: () => void): void {
  const settings = controls.querySelector<HTMLElement>(".map-display-options");
  const legend = document.createElement("details");
  legend.className = "unit-legend";
  legend.open = loadPreference(LEGEND_OPEN_KEY, false);
  legend.innerHTML = `<summary>${tr("unitLegendTitle")}</summary>${buildLegendHtml()}`;
  legend.addEventListener("toggle", () => savePreference(LEGEND_OPEN_KEY, legend.open));
  controls.querySelector(".map-legend")?.after(legend);

  const select = document.createElement("select");
  for (const mode of MODES) select.add(new Option(tr(MODE_LABEL_KEYS[mode]), mode));
  select.value = currentMode;
  select.addEventListener("change", () => {
    currentMode = MODES.find((mode) => mode === select.value) ?? "full";
    saveChoicePreference(MODE_KEY, currentMode);
    onChange();
  });
  const label = document.createElement("label");
  label.append(tr("optUnitDisplay"), select);
  settings?.append(label);
}
