import { attachSpectatorOptions } from "./spectator-options";
import { attachUnitDisplayOptions } from "./unit-display";
import { getIdeologyName } from "./ui-names";
import { getPlayerNation } from "../sim/player-nation";
import type { MesoRegionId } from "../worldgen/meso-region";
import { tr, type MessageKey } from "./i18n";
import { TERRAIN_COLORS } from "../render/terrain-color";
import { AGRICULTURE_COLORS } from "../render/agriculture-overlay";
import { getPopulationLabel, isPopulationMode } from "../render/population-map";
import { countReligionDistricts, getReligionColor } from "../sim/religions";
import { POPULATION_DIMENSIONS, POPULATION_GROUPS, populationColor } from "../sim/regional-population";
import type { NationId } from "../worldgen/nation";
import { getNationFaction } from "../sim/factions";
import { getNationIdeology, getNationName } from "../sim/nation-identity";
import { isNationPresent } from "../sim/nation-active";
import { getSubjectOverlord } from "../sim/subject-governments";
import { getOwnerByMesoId } from "../sim/world-cache";
import type { WorldState } from "../sim/world-state";
import { getMapView, selectMapNation, setMapMode, type MapMode } from "../render/map-view-state";
import { CLAIM_COLORS, getMapClaims } from "../render/claim-map-data";
import { GOVERNMENT_FORMS, getGovernmentForm, type GovernmentForm } from "../sim/government-forms";
import { GOVERNMENT_COLORS, DIPLOMATIC_COLORS, getDiplomaticStatus, getFactionColor, getOccupationSummary, getPoliticalFill, SUBJECT_MAP_MARKER } from "../render/political-map-data";
import { buildRegionBounds, findRegion } from "../render/region/hit-test";
import type { Renderer } from "../render/renderer";
import type { FrontDebugOverlay } from "../render/front-debug-overlay";
const GOVERNMENT_FORM_KEYS = { kingdom: "govKingdomCount", empire: "govEmpireCount", republic: "govRepublicCount", theocracy: "govTheocracyCount", federation: "govFederationCount" } as const;

const esc = (value: unknown) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));
const POPULATION_KEYS = ["Q", "W", "R"] as const;
const color = (value: number) => `#${value.toString(16).padStart(6, "0")}`;

/** Message keys of the one-line tooltips on the map mode buttons. */
const MODE_TOOLTIP_KEYS: Readonly<Record<string, MessageKey>> = {
  political: "tipPolitical", terrain: "tipTerrain", diplomacy: "tipDiplomacy", factions: "tipFactions", claims: "tipClaims",
  ancestry: "tipAncestry", culture: "tipCulture", faith: "tipFaith", debug: "tipDebug",
};

/** Message keys of terrain legend entries. */
const TERRAIN_KEYS: Readonly<Record<string, MessageKey>> = { plains: "terrainPlains", highlands: "terrainHighlands", mountains: "terrainMountains" };

/** Message keys of agricultural legend entries. */
const FARM_KEYS: readonly MessageKey[] = ["farmLimited", "farmWorkable", "farmProductive"];

export function attachMapControls(root: HTMLElement, renderer: Renderer, world: WorldState,
  debug: FrontDebugOverlay, society: { openDiplomacy: () => void; openFactions: () => void; close: () => void }, onRegionSelected?: (id: MesoRegionId | null) => void, onUnitDisplayChange?: () => void): { update: () => void } {
  const controls = document.createElement("section"); controls.className = "map-controls"; controls.setAttribute("aria-label", tr("mapDisplayLabel"));
  controls.innerHTML = `<nav class="map-mode-buttons" aria-label="${tr("mapModesLabel")}"><button type="button" data-map-mode="political">${tr("modePolitical")}</button><button type="button" data-map-mode="terrain">${tr("modeTerrain")}</button><button type="button" data-map-mode="diplomacy">${tr("modeDiplomacy")} <kbd>E</kbd></button><button type="button" data-map-mode="factions">${tr("modeFactions")}</button><button type="button" data-map-mode="government">${tr("modeGovernment")}</button><button type="button" data-map-mode="claims">${tr("modeClaims")} <kbd>C</kbd></button>${POPULATION_DIMENSIONS.map((mode, index) => `<button type="button" data-map-mode="${mode}">${getPopulationLabel(mode)} <kbd>${POPULATION_KEYS[index]}</kbd></button>`).join("")}<button type="button" data-map-mode="debug">${tr("modeDebug")} <kbd>F</kbd></button></nav>
    <details class="map-display-options"><summary>${tr("displaySettings")}</summary><label><input type="checkbox" data-map-option="provinceBorders" checked>${tr("optProvinceBorders")}</label><label><input type="checkbox" data-map-option="districtBorders">${tr("optDistrictGrid")}</label><label><input type="checkbox" data-map-option="labels" checked>${tr("optCountryNames")}</label><label><input type="checkbox" data-map-option="occupations" checked>${tr("optOccupation")}</label><label><input type="checkbox" data-map-option="farmland">${tr("optFarmland")}</label><label><input type="checkbox" data-era-tint checked>${tr("optEraTint")}</label></details>
    <div class="map-selection" data-map-view="selection"></div><div class="map-legend" data-map-view="legend"></div><p class="map-message" role="status" data-map-view="message"></p>`;
  root.appendChild(controls);
  attachSpectatorOptions(controls);
  attachUnitDisplayOptions(controls, () => onUnitDisplayChange?.());
  // Tooltips explain what each map mode colours.
  for (const [mode, key] of Object.entries(MODE_TOOLTIP_KEYS)) controls.querySelector(`[data-map-mode="${mode}"]`)?.setAttribute("title", tr(key));
  const view = (name: string) => controls.querySelector<HTMLElement>(`[data-map-view="${name}"]`)!;
  const enter = (mode: MapMode) => {
    if (!setMapMode(world, mode)) { view("message").textContent = tr("selectNationFirst"); return; }
    view("message").textContent = "";
    if (mode === "diplomacy") society.openDiplomacy();
    else society.close();
    update(true);
  };
  controls.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button"); if (!button) return;
    if (button.dataset.mapMode) enter(button.dataset.mapMode as MapMode);
    if (button.dataset.mapAction === "diplomacy") enter("diplomacy");
    if (button.dataset.mapAction === "factions") society.openFactions();
  });
  controls.addEventListener("change", (event) => {
    const tint = event.target as HTMLInputElement;
    if (tint.dataset.eraTint !== undefined) document.body.classList.toggle("era-tint-off", !tint.checked);
    const input = event.target as HTMLInputElement, key = input.dataset.mapOption as "provinceBorders" | "districtBorders" | "labels" | "occupations" | "farmland";
    if (key) { const state = getMapView(world); state[key] = input.checked; state.revision += 1; update(true); }
  });
  const bounds = buildRegionBounds(world.microRegions);
  let down: { x: number; y: number } | null = null, dragged = false;
  renderer.app.stage.on("pointerdown", (event) => { down = { x: event.global.x, y: event.global.y }; dragged = false; });
  renderer.app.stage.on("pointermove", (event) => { if (down && Math.hypot(event.global.x - down.x, event.global.y - down.y) > 5) dragged = true; });
  renderer.app.stage.on("pointertap", (event) => {
    down = null;
    if (dragged || event.button !== 0) { dragged = false; return; }
    const point = renderer.worldContainer.toLocal(event.global), region = findRegion(point, world.microRegions, bounds);
    const owner = region?.mesoRegionId ? getOwnerByMesoId(world).get(region.mesoRegionId) ?? null : null;
    onRegionSelected?.(region?.mesoRegionId ?? null);
    selectMapNation(world, owner);
    if (getMapView(world).mode === "diplomacy" && owner && !getPlayerNation(world)) society.openDiplomacy();
    update(true);
  });
  window.addEventListener("keydown", (event) => {
    if (event.repeat || (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest("input,select,textarea")))) return;
    if (!event.ctrlKey && !event.metaKey && !event.altKey) {
      const mode = POPULATION_DIMENSIONS.find((_, index) => event.code === `Key${POPULATION_KEYS[index]}`);
      if (mode) { event.preventDefault(); enter(getMapView(world).mode === mode ? "political" : mode); }
      if (event.code === "Escape" && isPopulationMode(getMapView(world).mode)) enter("political");
    }
    if (event.code === "KeyE") { event.preventDefault(); enter("diplomacy"); }
    if (event.code === "KeyF") { event.preventDefault(); enter(getMapView(world).mode === "debug" ? "political" : "debug"); }
    if (event.code === "KeyC" && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); const state = getMapView(world); enter(state.mode === "claims" ? state.claimsReturnMode ?? "political" : "claims"); }
    if (event.code === "KeyD") enter("debug");
    if (event.code === "Escape" && ["diplomacy", "claims"].includes(getMapView(world).mode)) { const state = getMapView(world); enter(state.mode === "claims" ? state.claimsReturnMode ?? "political" : "political"); }
  });
  let lastRender = -Infinity, lastContentKey = "";
  const update = (force = false) => {
    const state = getMapView(world);
    const active = world.nations.filter((nation) => isNationPresent(world, nation));
    if (state.selectedNationId && !active.some((nation) => nation.id === state.selectedNationId)) {
      state.selectedNationId = null; state.diplomaticFocusId = null; state.targetNationId = null;
      if (state.mode === "diplomacy" || state.mode === "claims") state.mode = "political";
      state.revision += 1;
    }
    if (state.diplomaticFocusId && !active.some((nation) => nation.id === state.diplomaticFocusId)) {
      state.diplomaticFocusId = null;
      if (state.mode === "diplomacy" || state.mode === "claims") state.mode = "political";
      state.revision += 1;
    }
    debug.setEnabled(state.mode === "debug");
    const panel = renderer.uiContainer.getChildByName("FrontDebugConfig"); if (panel) panel.visible = state.mode === "debug";
    if (!force && performance.now() - lastRender < 500) return;
    lastRender = performance.now();
    const claims = state.mode === "claims" && state.selectedNationId ? getMapClaims(world, state.selectedNationId) : [];
    const contentKey = JSON.stringify([world.religions?.version ?? 0, world.populationPolicyRevision ?? 0, world.exileGovernments?.version ?? 0, claims, state.mode, state.revision, world.factions?.version ?? 0,
      active.map((nation) => [nation.id, nation.name, nation.ideologyId]), world.occupation.version, world.territoryVersion, world.militaryAccess?.version ?? 0,
      state.diplomaticFocusId && state.targetNationId ? getDiplomaticStatus(world, state.diplomaticFocusId, state.targetNationId) : null]);
    if (contentKey === lastContentKey) return;
    lastContentKey = contentKey;
    for (const button of controls.querySelectorAll<HTMLElement>("[data-map-mode]")) button.setAttribute("aria-pressed", String(button.dataset.mapMode === state.mode));
    const selected = state.selectedNationId;
    view("selection").innerHTML = selected ? `<strong>${esc(getNationName(world, selected))}</strong><span>${world.exileGovernments?.byNationId.get(selected)?.status === "exiled" ? tr("govInExile", esc(getNationName(world, world.exileGovernments.byNationId.get(selected)!.hostId))) : ""}${esc(getIdeologyName(getNationIdeology(world, selected)))} · ${esc(getNationFaction(world, selected)?.name ?? tr("nonAligned"))}</span><button type="button" data-map-action="diplomacy">${tr("openDiplomacy")}</button><button type="button" data-map-mode="claims">${tr("viewClaims")}</button>` : `<span>${tr("clickNation")}</span>`;
    if (state.mode === "diplomacy" && state.diplomaticFocusId) {
      const labels = { selected: tr("relSelected"), friendly: tr("relFriendly"), neutral: tr("relNeutral"), hostile: tr("relHostile"), war: tr("relWar") };
      view("legend").innerHTML = `<h2>${tr("relationsWith", esc(getNationName(world, state.diplomaticFocusId)))}</h2>${Object.entries(DIPLOMATIC_COLORS).map(([status, value]) => `<span class="map-legend-item"><i style="background:${color(value)}"></i>${labels[status as keyof typeof labels]}</span>`).join("")}${state.targetNationId ? `<p>${esc(getNationName(world, state.targetNationId))}: ${labels[getDiplomaticStatus(world, state.diplomaticFocusId, state.targetNationId)]}</p>` : ""}`;
    } else if (state.mode === "claims" && selected) {
      const owners = new Map<NationId, number>();
      for (const claim of claims) owners.set(claim.ownerId, (owners.get(claim.ownerId) ?? 0) + 1);
      view("legend").innerHTML = `<h2>${tr("claimsTitle", esc(getNationName(world, selected)))}</h2>
        <span class="map-legend-item"><i style="background:${color(CLAIM_COLORS.home)}"></i>${tr("claimHome")}</span>
        <span class="map-legend-item"><i style="background:${color(CLAIM_COLORS.weak)}"></i>${tr("claimInterest")}</span>
        <span class="map-legend-item"><i style="background:${color(CLAIM_COLORS.strong)}"></i>${tr("claimStrong")}</span>
        <span class="map-legend-item"><i style="background:transparent;border:2px solid ${color(CLAIM_COLORS.demand)}"></i>${tr("claimUltimatum")}</span>
        <p>${claims.length ? tr("claimedDistricts", claims.length, claims.filter((claim) => claim.demanded).length) : tr("noClaims")}</p>
        ${[...owners].map(([id, count]) => `<span class="map-legend-item">${tr("districtCount", esc(getNationName(world, id)), count)}</span>`).join("")}
        <p>${tr("claimsHelp")}</p>`;
    } else if (isPopulationMode(state.mode)) {
      const religions = state.mode === "faith" ? world.religions : undefined;
      if (religions) {
        const counts = countReligionDistricts(religions);
        view("legend").innerHTML = `<h2>${tr("popByDistrict", getPopulationLabel(state.mode))}</h2>${[...religions.byId.values()].filter((religion) => counts.has(religion.id)).sort((a, b) => counts.get(b.id)! - counts.get(a.id)!).map((religion) => `<span class="map-legend-item"><i style="background:${color(getReligionColor(religions, religion))}"></i>${esc(religion.name)} · ${counts.get(religion.id)}</span>`).join("")}<p>${tr("fcFaithLegendHelp")}</p><p>${tr("popHelp")}</p>`;
      } else view("legend").innerHTML = `<h2>${tr("popByDistrict", getPopulationLabel(state.mode))}</h2>${POPULATION_GROUPS[state.mode].map((name, index) => `<span class="map-legend-item"><i style="background:${color(populationColor(index))}"></i>${name}</span>`).join("")}<p>${tr("popHelp")}</p>`;
    } else if (state.mode === "government") {
      const counts = new Map<GovernmentForm, number>();
      for (const nation of active) counts.set(getGovernmentForm(world, nation), (counts.get(getGovernmentForm(world, nation)) ?? 0) + 1);
      view("legend").innerHTML = `<h2>${tr("governmentColors")}</h2>${GOVERNMENT_FORMS.map((form) => `<span class="map-legend-item"><i style="background:${color(GOVERNMENT_COLORS[form])}"></i>${tr(GOVERNMENT_FORM_KEYS[form], counts.get(form) ?? 0)}</span>`).join("")}`;
    } else if (state.mode === "factions") {
      const factions = (world.factions?.factions ?? []).filter((faction) => faction.memberIds.some((id) => active.some((nation) => nation.id === id)));
      const nonAligned = active.filter((nation) => !getNationFaction(world, nation.id)).length;
      view("legend").innerHTML = `<h2>${tr("factionColors")}</h2>${factions.map((faction) => `<span class="map-legend-item"><i style="background:${color(getFactionColor(faction.id))}"></i>${tr("factionLine", esc(faction.name), esc(getNationName(world, faction.leaderId)), faction.memberIds.filter((id) => active.some((nation) => nation.id === id)).length)}</span>`).join("")}<span class="map-legend-item"><i style="background:#7b8899"></i>${tr("nonAlignedCount", nonAligned)}</span><button type="button" data-map-action="factions">${tr("manageFactions")}</button>`;
    } else if (state.mode === "terrain") {
      view("legend").innerHTML = Object.entries(TERRAIN_COLORS).map(([label, value]) =>
        `<span class="map-legend-item"><i style="background:${color(value)}"></i>${tr(TERRAIN_KEYS[label] ?? "terrainPlains")}</span>`).join("");
    } else view("legend").innerHTML = state.mode === "debug" ? `<span>${tr("debugViewNote")}</span>` : "";
    if (state.mode !== "debug" && state.labels && active.some(({ id }) => getSubjectOverlord(world, id))) {
      view("legend").innerHTML += `<span class="map-legend-item">${SUBJECT_MAP_MARKER} ${tr("puppetGov")}</span>`;
    }
    if (state.mode !== "debug" && state.mode !== "terrain" && state.farmland) {
      view("legend").innerHTML += `<h2>${tr("agriculture")}</h2>${AGRICULTURE_COLORS.map(({ color: tint }, index) =>
        `<span class="map-legend-item"><i style="background:${color(tint)}"></i>${tr(FARM_KEYS[index]!)}</span>`).join("")}`;
    }
    if (state.mode !== "debug" && state.mode !== "terrain" && state.occupations) {
      const occupations = getOccupationSummary(world);
      if (occupations.length) view("legend").innerHTML += `<h2>${tr("occupiedTitle")}</h2><span class="map-legend-item"><i class="occupation-swatch"></i>${tr("occupiedHelp")}</span>${occupations.slice(0, 5).map((entry) => `<span class="map-legend-item"><i style="background:${color(getPoliticalFill(world, entry.occupierId))}"></i>${esc(getNationName(world, entry.ownerId))} → ${esc(getNationName(world, entry.occupierId))} · ${entry.regions}</span>`).join("")}`;
    }
  };
  update(true);
  return { update: () => update() };
}
