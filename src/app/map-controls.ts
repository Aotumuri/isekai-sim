import { getPlayerNation } from "../sim/player-nation";
import type { MesoRegionId } from "../worldgen/meso-region";
import { TERRAIN_COLORS } from "../render/terrain-color";
import { AGRICULTURE_COLORS } from "../render/agriculture-overlay";
import { isPopulationMode, POPULATION_LABELS } from "../render/population-map";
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
import { DIPLOMATIC_COLORS, getDiplomaticStatus, getFactionColor, getOccupationSummary, getPoliticalFill, SUBJECT_MAP_MARKER } from "../render/political-map-data";
import { buildRegionBounds, findRegion } from "../render/region/hit-test";
import type { Renderer } from "../render/renderer";
import type { FrontDebugOverlay } from "../render/front-debug-overlay";
const esc = (value: unknown) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));
const POPULATION_KEYS = ["Q", "W", "R"] as const;
const color = (value: number) => `#${value.toString(16).padStart(6, "0")}`;

/** One-line explanations shown as tooltips on the map mode buttons. */
const MODE_TOOLTIPS: Readonly<Record<string, string>> = {
  political: "Territory coloured by owning nation",
  terrain: "Land shape, rivers and vegetation without political colours",
  diplomacy: "Relations of the selected nation: allies, rivals, enemies",
  factions: "Political factions inside the selected nation",
  claims: "Territorial claims of the selected nation",
  ancestry: "Dominant ancestry of each region",
  culture: "Dominant culture of each region",
  faith: "Dominant religion of each region",
  debug: "Front lines and simulation internals",
};

export function attachMapControls(root: HTMLElement, renderer: Renderer, world: WorldState,
  debug: FrontDebugOverlay, society: { openDiplomacy: () => void; openFactions: () => void; close: () => void }, onRegionSelected?: (id: MesoRegionId | null) => void): { update: () => void } {
  const controls = document.createElement("section"); controls.className = "map-controls"; controls.setAttribute("aria-label", "Map display");
  controls.innerHTML = `<nav class="map-mode-buttons" aria-label="Map modes"><button type="button" data-map-mode="political">Political</button><button type="button" data-map-mode="terrain">Terrain</button><button type="button" data-map-mode="diplomacy">Diplomacy <kbd>E</kbd></button><button type="button" data-map-mode="factions">Factions</button><button type="button" data-map-mode="claims">Claims <kbd>C</kbd></button>${POPULATION_DIMENSIONS.map((mode, index) => `<button type="button" data-map-mode="${mode}">${POPULATION_LABELS[mode]} <kbd>${POPULATION_KEYS[index]}</kbd></button>`).join("")}<button type="button" data-map-mode="debug">Debug <kbd>F</kbd></button></nav>
    <details class="map-display-options"><summary>Display settings</summary><label><input type="checkbox" data-map-option="provinceBorders" checked> Province borders</label><label><input type="checkbox" data-map-option="districtBorders"> District grid</label><label><input type="checkbox" data-map-option="labels" checked> Country names</label><label><input type="checkbox" data-map-option="occupations" checked> Occupation overlay</label><label><input type="checkbox" data-map-option="farmland"> Agricultural land</label></details>
    <div class="map-selection" data-map-view="selection"></div><div class="map-legend" data-map-view="legend"></div><p class="map-message" role="status" data-map-view="message"></p>`;
  root.appendChild(controls);
  // Tooltips explain what each map mode colours.
  for (const [mode, tip] of Object.entries(MODE_TOOLTIPS)) controls.querySelector(`[data-map-mode="${mode}"]`)?.setAttribute("title", tip);
  const view = (name: string) => controls.querySelector<HTMLElement>(`[data-map-view="${name}"]`)!;
  const enter = (mode: MapMode) => {
    if (!setMapMode(world, mode)) { view("message").textContent = "Select a nation on the map first."; return; }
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
    const input = event.target as HTMLInputElement, key = input.dataset.mapOption as "provinceBorders" | "districtBorders" | "labels" | "occupations" | "farmland";
    if (key) { const state = getMapView(world); state[key] = input.checked; state.revision += 1; update(true); }
  });
  const bounds = buildRegionBounds(world.microRegions);
  let down: { x: number; y: number } | null = null, dragged = false;
  renderer.app.stage.on("pointerdown", (event) => { down = { x: event.global.x, y: event.global.y }; dragged = false; });
  renderer.app.stage.on("pointermove", (event) => { if (down && Math.hypot(event.global.x - down.x, event.global.y - down.y) > 5) dragged = true; });
  renderer.app.stage.on("pointertap", (event) => {
    down = null;
    if (dragged || event.button !== 0 || event.global.x > renderer.app.screen.width - renderer.uiRightWidth) { dragged = false; return; }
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
    const contentKey = JSON.stringify([world.populationPolicyRevision ?? 0, world.exileGovernments?.version ?? 0, claims, state.mode, state.revision, world.factions?.version ?? 0,
      active.map((nation) => [nation.id, nation.name, nation.ideologyId]), world.occupation.version, world.territoryVersion, world.militaryAccess?.version ?? 0,
      state.diplomaticFocusId && state.targetNationId ? getDiplomaticStatus(world, state.diplomaticFocusId, state.targetNationId) : null]);
    if (contentKey === lastContentKey) return;
    lastContentKey = contentKey;
    for (const button of controls.querySelectorAll<HTMLElement>("[data-map-mode]")) button.setAttribute("aria-pressed", String(button.dataset.mapMode === state.mode));
    const selected = state.selectedNationId;
    view("selection").innerHTML = selected ? `<strong>${esc(getNationName(world, selected))}</strong><span>${world.exileGovernments?.byNationId.get(selected)?.status === "exiled" ? `Government in exile · Host: ${esc(getNationName(world, world.exileGovernments.byNationId.get(selected)!.hostId))} · ` : ""}${esc(getNationIdeology(world, selected).name)} · ${esc(getNationFaction(world, selected)?.name ?? "Non-aligned")}</span><button type="button" data-map-action="diplomacy">Open diplomacy · E</button><button type="button" data-map-mode="claims">View territorial claims · C</button>` : '<span>Click a nation to select it. E: Diplomacy · C: Territorial claims.</span>';
    if (state.mode === "diplomacy" && state.diplomaticFocusId) {
      const labels = { selected: "Reference nation", friendly: "Friendly", neutral: "Neutral", hostile: "Hostile", war: "At war" };
      view("legend").innerHTML = `<h2>Relations with ${esc(getNationName(world, state.diplomaticFocusId))}</h2>${Object.entries(DIPLOMATIC_COLORS).map(([status, value]) => `<span class="map-legend-item"><i style="background:${color(value)}"></i>${labels[status as keyof typeof labels]}</span>`).join("")}${state.targetNationId ? `<p>${esc(getNationName(world, state.targetNationId))}: ${labels[getDiplomaticStatus(world, state.diplomaticFocusId, state.targetNationId)]}</p>` : ""}`;
    } else if (state.mode === "claims" && selected) {
      const owners = new Map<NationId, number>();
      for (const claim of claims) owners.set(claim.ownerId, (owners.get(claim.ownerId) ?? 0) + 1);
      view("legend").innerHTML = `<h2>Territorial claims · ${esc(getNationName(world, selected))}</h2>
        <span class="map-legend-item"><i style="background:${color(CLAIM_COLORS.home)}"></i>Home territory</span>
        <span class="map-legend-item"><i style="background:${color(CLAIM_COLORS.weak)}"></i>Interest · 20</span>
        <span class="map-legend-item"><i style="background:${color(CLAIM_COLORS.strong)}"></i>Strong claim · 100</span>
        <span class="map-legend-item"><i style="background:transparent;border:2px solid ${color(CLAIM_COLORS.demand)}"></i>Active ultimatum</span>
        <p>${claims.length ? `${claims.length} claimed districts · ${claims.filter((claim) => claim.demanded).length} formally demanded` : "No foreign territorial claims."}</p>
        ${[...owners].map(([id, count]) => `<span class="map-legend-item">${esc(getNationName(world, id))} · ${count} ${count === 1 ? "district" : "districts"}</span>`).join("")}
        <p>Hold Space over a district for details. Click another nation to view its claims. C / Esc: Return.</p>`;
    } else if (isPopulationMode(state.mode)) {
      view("legend").innerHTML = `<h2>${POPULATION_LABELS[state.mode]} by district</h2>${POPULATION_GROUPS[state.mode].map((name, index) => `<span class="map-legend-item"><i style="background:${color(populationColor(index))}"></i>${name}</span>`).join("")}<p>Base color shows the largest group. Colored dots show the second-largest group where it makes up at least 20%. Hold Space over a district for all shares.</p>`;
    } else if (state.mode === "factions") {
      const factions = (world.factions?.factions ?? []).filter((faction) => faction.memberIds.some((id) => active.some((nation) => nation.id === id)));
      const nonAligned = active.filter((nation) => !getNationFaction(world, nation.id)).length;
      view("legend").innerHTML = `<h2>Faction colors</h2>${factions.map((faction) => `<span class="map-legend-item"><i style="background:${color(getFactionColor(faction.id))}"></i>${esc(faction.name)} · Leader: ${esc(getNationName(world, faction.leaderId))} · ${faction.memberIds.filter((id) => active.some((nation) => nation.id === id)).length}</span>`).join("")}<span class="map-legend-item"><i style="background:#7b8899"></i>Non-aligned · ${nonAligned}</span><button type="button" data-map-action="factions">Manage factions</button>`;
    } else if (state.mode === "terrain") {
      view("legend").innerHTML = Object.entries(TERRAIN_COLORS).map(([label, value]) =>
        `<span class="map-legend-item"><i style="background:${color(value)}"></i>${label[0]!.toUpperCase() + label.slice(1)}</span>`).join("");
    } else view("legend").innerHTML = state.mode === "debug" ? '<span>Debug view: original district grid, occupation overlays and operational markers.</span>' : "";
    if (state.mode !== "debug" && state.labels && active.some(({ id }) => getSubjectOverlord(world, id))) {
      view("legend").innerHTML += `<span class="map-legend-item">${SUBJECT_MAP_MARKER} Puppet government</span>`;
    }
    if (state.mode !== "debug" && state.mode !== "terrain" && state.farmland) {
      view("legend").innerHTML += `<h2>Agricultural land</h2>${AGRICULTURE_COLORS.map(({ color: tint, label }) =>
        `<span class="map-legend-item"><i style="background:${color(tint)}"></i>${label}</span>`).join("")}`;
    }
    if (state.mode !== "debug" && state.mode !== "terrain" && state.occupations) {
      const occupations = getOccupationSummary(world);
      if (occupations.length) view("legend").innerHTML += `<h2>Occupied territory</h2><span class="map-legend-item"><i class="occupation-swatch"></i>Stripes show the occupier; borders show the owner.</span>${occupations.slice(0, 5).map((entry) => `<span class="map-legend-item"><i style="background:${color(getPoliticalFill(world, entry.occupierId))}"></i>${esc(getNationName(world, entry.ownerId))} → ${esc(getNationName(world, entry.occupierId))} · ${entry.regions}</span>`).join("")}`;
    }
  };
  update(true);
  return { update: () => update() };
}
