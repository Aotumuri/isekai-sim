// Offers an optional, closed-by-default sandbox toolbar: powers on the selected nation and tools applied to a clicked district.
import { formatLocalizedDate, getUiLanguage, tr } from "./i18n";
import { translateEventMessage } from "./event-translation";
import type { MessageKey } from "./locales/en";
import { getMapView } from "../render/map-view-state";
import { getNationName } from "../sim/nation-identity";
import { DIVINE_POWERS, DISTRICT_TOOLS, invokeDivinePower, runChaos, setChaos, useDistrictTool, type DistrictTool, type DivinePower } from "../sim/divine-powers";
import type { NationId } from "../worldgen/nation";
import type { Vec2 } from "../utils/vector";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "../sim/world-state";

const POWER_LABELS: Readonly<Record<DivinePower, MessageKey>> = {
  plague: "godPlague", earthquake: "godEarthquake", locusts: "godLocusts", "golden-age": "godGoldenAge",
  bounty: "godBounty", unrest: "godUnrest", calm: "godCalm", "smite-ruler": "godSmiteRuler", "incite-war": "godIncite", peace: "godPeace",
};

const TOOL_LABELS: Readonly<Record<DistrictTool, MessageKey>> = {
  meteor: "godToolMeteor", flood: "godToolFlood", wildfire: "godToolWildfire", blessing: "godToolBlessing",
  annex: "godToolAnnex", settle: "godToolSettle", sink: "godToolSink", raise: "godToolRaise", volcano: "godToolVolcano", city: "godToolCity", ally: "godToolAlly", marry: "godToolMarry", "declare-war": "godToolWar", monster: "godToolMonster", drought: "godToolDrought", rain: "godToolRain", blizzard: "godToolBlizzard", "found-nation": "godToolFoundNation",
};

/** Handle returned by {@link attachDivineControls}. */
export interface DivineControls {
  /** Refreshes labels and enabled state. */
  update: () => void;
  /** Applies the armed map tool to a clicked district; call before the click changes the selected nation. */
  clickDistrict: (districtId: MesoRegionId | null) => void;
}

/**
 * Attaches the sandbox panel; it stays collapsed and no tool is armed, so a world left alone is never touched.
 *
 * @param root Element the panel is appended to.
 * @param world World the tools act on.
 * @param focusNation Moves the camera to a nation when its timeline entry is clicked.
 * @param onStrike Called with the district center and tool whenever a map tool lands, for visual effects.
 * @returns Handlers to refresh the panel and to deliver map clicks.
 */
export function attachDivineControls(root: HTMLElement, world: WorldState, onStrike?: (center: Vec2, tool: DistrictTool) => void, focusNation?: (id: NationId) => void): DivineControls {
  const panel = document.createElement("details");
  panel.className = "map-controls divine-controls";
  Object.assign(panel.style, { top: "auto", right: "auto", left: "12px", bottom: "12px", width: "260px", maxHeight: "calc(100dvh - 70px)", overflow: "auto" });
  panel.innerHTML = `<summary data-title></summary><p data-hint></p><p data-target></p>
    <strong data-nation-heading></strong><div data-powers></div>
    <strong data-map-heading></strong><div data-tools></div><p data-armed></p>
    <label><input type="checkbox" data-wide> <span data-wide-label></span></label>
    <label><input type="checkbox" data-chaos> <span data-chaos-label></span></label>
    <strong data-log-heading></strong><ol data-log></ol>
    <strong data-world-heading style="display:block"></strong><div data-world></div>`;
  root.append(panel);
  const q = (selector: string) => panel.querySelector<HTMLElement>(selector)!;
  const powerButtons = new Map<DivinePower, HTMLButtonElement>();
  for (const power of DIVINE_POWERS) {
    const button = document.createElement("button");
    button.type = "button";
    button.onclick = () => {
      const id = getMapView(world).selectedNationId;
      if (id) invokeDivinePower(world, id, power);
    };
    powerButtons.set(power, button);
    q("[data-powers]").append(button);
  }
  // World actions restart the page: a new random world, or the same seed from year 0.
  const worldActions: Array<[MessageKey, () => void]> = [
    ["godNewWorld", () => window.location.assign(window.location.pathname)],
    ["godReplaySeed", () => {
      const params = new URLSearchParams(window.location.search);
      params.set("seed", String(world.worldSeed ?? ""));
      window.location.assign(`${window.location.pathname}?${params.toString()}`);
    }],
  ];
  const worldButtons = worldActions.map(([key, run]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.onclick = run;
    q("[data-world]").append(button);
    return [key, button] as const;
  });
  const chaos = panel.querySelector<HTMLInputElement>("[data-chaos]")!;
  chaos.checked = world.chaos?.enabled === true;
  chaos.onchange = () => setChaos(world, chaos.checked);
  const strike = (districtId: MesoRegionId, tool: DistrictTool) => {
    const center = world.mesoRegions.find((region) => region.id === districtId)?.center;
    if (center) onStrike?.(center, tool);
  };
  let loggedCount = -1;
  const renderLog = () => {
    const log = world.divineLog ?? [];
    const key = log.length + (log[log.length - 1]?.tick ?? 0);
    if (key === loggedCount) return;
    loggedCount = key;
    const language = getUiLanguage();
    q("[data-log-heading]").textContent = tr("godTimeline");
    q("[data-log]").replaceChildren(...log.slice(-8).reverse().map((entry) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `${formatLocalizedDate(language, entry.tick)} — ${translateEventMessage(language, entry.message)}`;
      button.onclick = () => { const id = entry.nationIds[0]; if (id) focusNation?.(id as NationId); };
      item.append(button);
      return item;
    }));
  };
  const wide = panel.querySelector<HTMLInputElement>("[data-wide]")!;
  let armed: DistrictTool | null = null;
  const toolButtons = new Map<DistrictTool, HTMLButtonElement>();
  for (const tool of DISTRICT_TOOLS) {
    const button = document.createElement("button");
    button.type = "button";
    button.onclick = () => toggleTool(tool);
    toolButtons.set(tool, button);
    q("[data-tools]").append(button);
  }
  // Alt+1..9 arms the first nine map tools while the panel is open; Escape disarms.
  const toggleTool = (tool: DistrictTool) => { armed = armed === tool ? null : tool; shownKey = ""; update(); };
  window.addEventListener("keydown", (event) => {
    if (!panel.open || event.repeat || (event.target instanceof HTMLElement && event.target.closest("input,select,textarea"))) return;
    if (event.code === "Escape" && armed) { armed = null; shownKey = ""; update(); return; }
    const index = event.altKey ? Number(/^Digit([1-9])$/.exec(event.code)?.[1] ?? 0) - 1 : -1;
    const tool = DISTRICT_TOOLS[index];
    if (tool) { event.preventDefault(); toggleTool(tool); }
  });
  let shownKey = "";
  const update = () => {
    renderLog();
    const fired = runChaos(world);
    if (fired?.districtId && fired.tool) strike(fired.districtId, fired.tool);
    const id = getMapView(world).selectedNationId;
    const key = `${id ?? ""}:${tr("godMode")}:${armed}`;
    if (key === shownKey) return;
    shownKey = key;
    q("[data-title]").textContent = tr("godMode");
    q("[data-hint]").textContent = tr("godModeHint");
    q("[data-target]").textContent = id ? getNationName(world, id) : tr("godNoNation");
    q("[data-nation-heading]").textContent = tr("godNationTools");
    q("[data-map-heading]").textContent = tr("godMapTools");
    for (const [power, button] of powerButtons) { button.textContent = tr(POWER_LABELS[power]); button.disabled = !id; }
    for (const [tool, button] of toolButtons) { const slot = DISTRICT_TOOLS.indexOf(tool) + 1; button.textContent = `${tr(TOOL_LABELS[tool])}${slot <= 9 ? ` [Alt+${slot}]` : ""}`; button.setAttribute("aria-pressed", String(armed === tool)); }
    q("[data-wide-label]").textContent = tr("godWideBrush");
    q("[data-chaos-label]").textContent = tr("godChaos");
    q("[data-world-heading]").textContent = tr("godWorld");
    for (const [key, button] of worldButtons) button.textContent = tr(key);
    q("[data-armed]").textContent = armed ? tr("godToolArmed", tr(TOOL_LABELS[armed])) : "";
  };
  const clickDistrict = (districtId: MesoRegionId | null) => {
    if (!armed || !districtId || !panel.open) return;
    // A wide brush also hits every district bordering the clicked one.
    const neighborIds = wide.checked ? world.mesoRegions.find((region) => region.id === districtId)?.neighbors.map((neighbor) => neighbor.id) ?? [] : [];
    for (const id of [districtId, ...neighborIds]) {
      if (useDistrictTool(world, id, armed, getMapView(world).selectedNationId)) strike(id, armed);
    }
  };
  return { update, clickDistrict };
}
