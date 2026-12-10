// Draws the rise and fall of the largest nations as a stacked area chart for passive observation.
import { createPowerHistory, getPowerSeries, recordPowerHistory, type PowerMetric } from "../sim/power-history";
import { getNationName } from "../sim/nation-identity";
import { getNationColor } from "../render/nation-color";
import { formatLocalizedDate, getUiLanguage, tr } from "./i18n";
import type { WorldState } from "../sim/world-state";

const SERIES_COUNT = 6;
const CHART_WIDTH = 196;
const CHART_HEIGHT = 64;
const OTHERS_COLOR = "#3a4a5f";

/**
 * Attaches the power history panel and returns its per-frame updater.
 *
 * @param root Element that receives the panel.
 * @param world World to observe.
 * @returns A function that samples the world and redraws the chart when a sample is added.
 */
export function attachPowerHistoryPanel(root: HTMLElement, world: WorldState): () => void {
  const history = createPowerHistory();
  const panel = document.createElement("aside");
  panel.className = "ranking-panel power-panel";
  const canvas = document.createElement("canvas");
  canvas.className = "power-chart";
  canvas.width = CHART_WIDTH * 2;
  canvas.height = CHART_HEIGHT * 2;
  canvas.style.width = `${CHART_WIDTH}px`;
  canvas.style.height = `${CHART_HEIGHT}px`;
  const legend = document.createElement("p");
  legend.className = "panel-hint power-legend";
  const span = document.createElement("p");
  span.className = "panel-hint";
  // The chart can show each nation's share of land, people or cash.
  let metric: PowerMetric = "land";
  const tabs = document.createElement("div");
  tabs.className = "power-tabs";
  const tabButtons = (["land", "population", "wealth"] as const).map((item) => {
    const button = Object.assign(document.createElement("button"), { type: "button", className: "power-tab", textContent: tr(item === "land" ? "powerMetricLand" : item === "population" ? "powerMetricPopulation" : "powerMetricWealth") });
    button.classList.toggle("active", item === metric);
    button.addEventListener("click", () => {
      metric = item;
      for (const other of tabButtons) other.classList.toggle("active", other === button);
      draw();
    });
    tabs.append(button);
    return button;
  });
  panel.append(Object.assign(document.createElement("h3"), { textContent: tr("powerTitle") }), tabs, canvas, legend, span);
  panel.hidden = true;
  root.append(panel);
  const context = canvas.getContext("2d");

  const draw = () => {
    if (!context || history.samples.length < 2) return;
    panel.hidden = false;
    const series = getPowerSeries(history, SERIES_COUNT, metric);
    const count = history.samples.length;
    const width = canvas.width, height = canvas.height;
    context.clearRect(0, 0, width, height);
    const xAt = (index: number) => (index / (count - 1)) * width;
    // Stack from the bottom: the largest peak first, remaining land last.
    const base = new Array<number>(count).fill(0);
    const bands = [...series.map((item) => ({ color: `#${getNationColor(item.nationId, world).toString(16).padStart(6, "0")}`, values: item.shares })),
      { color: OTHERS_COLOR, values: history.samples.map((_, index) => Math.max(0, 1 - series.reduce((sum, item) => sum + item.shares[index]!, 0))) }];
    for (const band of bands) {
      context.beginPath();
      for (let index = 0; index < count; index++) context.lineTo(xAt(index), height - (base[index]! + band.values[index]!) * height);
      for (let index = count - 1; index >= 0; index--) context.lineTo(xAt(index), height - base[index]! * height);
      context.closePath();
      context.fillStyle = band.color;
      context.globalAlpha = 0.85;
      context.fill();
      for (let index = 0; index < count; index++) base[index]! += band.values[index]!;
    }
    context.globalAlpha = 1;
    legend.replaceChildren(...series.map((item) => {
      const entry = document.createElement("span");
      entry.className = "power-legend-entry";
      entry.style.borderLeftColor = `#${getNationColor(item.nationId, world).toString(16).padStart(6, "0")}`;
      entry.textContent = getNationName(world, item.nationId, "short");
      return entry;
    }));
    span.textContent = tr("powerSpan", formatLocalizedDate(getUiLanguage(), history.samples[0]!.fastTick), formatLocalizedDate(getUiLanguage(), history.samples[count - 1]!.fastTick));
  };

  return () => { if (recordPowerHistory(world, history)) draw(); };
}
