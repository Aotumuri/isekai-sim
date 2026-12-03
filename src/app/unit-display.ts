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

/** Marker samples of the legend: inline SVGs that mirror the sprites drawn by `render/draw/units.ts`. */
const LEGEND_ROWS: ReadonlyArray<{ shape: string; label: MessageKey }> = [
  { shape: "", label: "unitLegendInfantry" },
  { shape: `<path d="M-4 0H4" stroke="#000" stroke-width="2"/>`, label: "unitLegendTank" },
  { shape: `<path d="M-3 3L0 -3L3 3Z" fill="none" stroke="#000" stroke-width="1.5"/>`, label: "unitLegendWarship" },
  { shape: `<path d="M-3 -3H3V3H-3ZM-1.5 0H1.5M0 -1.5V1.5" fill="none" stroke="#000" stroke-width="1.2"/>`, label: "unitLegendTransport" },
];

/**
 * Builds the legend markup explaining the unit markers.
 *
 * @returns HTML for the legend body.
 */
function buildLegendHtml(): string {
  const rows = LEGEND_ROWS.map(
    ({ shape, label }) => `<span class="map-legend-item"><svg width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true"><circle r="6" fill="#d9a441" stroke="#000" stroke-width="1.5"/>${shape}</svg>${tr(label)}</span>`,
  ).join("");
  return `${rows}<p>${tr("unitLegendHelp")}</p>`;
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
  legend.open = loadPreference(LEGEND_OPEN_KEY, true);
  legend.innerHTML = `<summary>${tr("unitLegendTitle")}</summary>${buildLegendHtml()}`;
  legend.addEventListener("toggle", () => savePreference(LEGEND_OPEN_KEY, legend.open));
  controls.querySelector(".map-legend")?.after(legend);

  const select = document.createElement("select");
  for (const mode of MODES) select.add(new Option(tr(MODE_LABEL_KEYS[mode]), mode));
  select.value = currentMode;
  const apply = () => { legend.hidden = currentMode === "hidden"; };
  select.addEventListener("change", () => {
    currentMode = MODES.find((mode) => mode === select.value) ?? "full";
    saveChoicePreference(MODE_KEY, currentMode);
    apply();
    onChange();
  });
  apply();
  const label = document.createElement("label");
  label.append(tr("optUnitDisplay"), select);
  settings?.append(label);
}
