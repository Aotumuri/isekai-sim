import { getWorldTechEra } from "../sim/tech-era";
import type { MesoRegionId } from "../worldgen/meso-region";
import { attachDivineControls } from "./divine-controls";
import { attachPossessionDeck } from "./possession-deck";
import { attachMapControls } from "./map-controls";
import { getUnitDisplayMode } from "./unit-display";
import { attachPlayerMap } from "../render/player-map";
import { attachSocietyPanel } from "./society-panel";
import { attachChroniclePanel } from "./chronicle-panel";
import { attachRankingPanel } from "./ranking-panel";
import { attachCommercePanel } from "./commerce-panel";
import { attachTradeHubMarkers } from "../render/draw/trade-hub-markers";
import { attachPowerHistoryPanel } from "./power-history-panel";
import { tr } from "./i18n";
import { getWorldTension } from "../sim/world-tension";
import { getWarBlocs } from "../sim/war-blocs";
import { getNationName } from "../sim/nation-identity";
import { attachHighlightsPanel } from "./highlights-panel";
import { attachRecordsPanel } from "./records-panel";
import { attachFaithCulturePanel } from "./faith-culture-panel";
import { createDefaultWorldConfig, createWorldConfig, type WorldMapPreset } from "../data/world-config";
import { drawCityCapitalIcons } from "../render/draw/city-capital-icons";
import { createFrontierMarkers } from "../render/draw/frontier-markers";
import { drawMesoBorders } from "../render/draw/meso-borders";
import { drawMicroRegions } from "../render/draw/micro-regions";
import { drawNationBorders } from "../render/draw/nation-borders";
import { drawTerritoryEffects, setTerritoryEffectsRenderer } from "../render/draw/territory-effects";
import { drawUnits } from "../render/draw/units";
import { attachRegionHoverUI } from "../render/region/hover-ui";
import { warmUpWorld } from "./warmup-loader";
import { createRenderer } from "../render/renderer";
import { attachTopBar } from "./top-bar";
import { bindDrawerState, yieldDockToDocks, yieldDocksToDrawer } from "./layout";
import { attachViewControls } from "../render/view/controls";
import { createCameraFocus } from "../render/view/camera-focus";
import { getNationColor } from "../render/nation-color";
import type { NationId } from "../worldgen/nation";
import { attachFrontDebugOverlay } from "../render/front-debug-overlay";
import { createWorld } from "../sim/create-world";
import { leavePlayerNation } from "../sim/player-nation";
import { createSimClock, getSpeedMultiplier } from "../sim/time";
import { updateSimulation } from "../sim/update";
import { attachImmersiveMode } from "./immersive-mode";
import { createFrontPulse } from "../render/draw/front-pulse";
import { listFrontLinks } from "../render/front-links";
import { FRONT_PULSE_OFF_CLASS } from "./spectator-options";
import { attachCinemaMode } from "./cinema-mode";
import { attachTimelinePanel } from "./timeline-panel";
import { CAPTURE_STYLE, createCapitalFallEffect, TOOL_COLORS } from "../render/draw/capital-fall-effect";
import { getOwnerByMesoId } from "../sim/world-cache";
import { attachWarPanel } from "./war-panel";
import { attachTimeControls } from "./time-controls";
import { createCitySizeFactor } from "../render/city-size-factor";
import type { WorldState } from "../sim/world-state";

const MAX_UNIT_ANIMATION_SPEED = 4;
const CALM_UNIT_ALPHA = 0.5;
const CALM_UNIT_SCALE = 0.7;
/** Most capture pings started by one territory change. */
const MAX_CAPTURE_PINGS = 12;
/** Nation possession is hidden until the redesigned command UI is ready. */
const NATION_PLAY_ENABLED = true;

type GameSetup = { world?: WorldState; paused?: boolean; preset?: WorldMapPreset; onWorldReady?: (world: WorldState) => void };

/** Starts a game, simulating the "?warmup" years first (time-sliced, with a progress overlay) when requested. */
export function createGame(root: HTMLElement, setup: GameSetup = {}): void {
  // A "warmup" query parameter (in-world years, at most 100) simulates ahead before the first frame, for inspecting mid-game history.
  const warmupYears = Math.min(100, Number(new URLSearchParams(window.location.search).get("warmup")));
  if (setup.world || !Number.isFinite(warmupYears) || warmupYears <= 0) {
    startGame(root, setup);
    return;
  }
  const config = createDefaultWorldConfig(setup.preset);
  const requestedSeed = Number(new URLSearchParams(window.location.search).get("seed"));
  if (Number.isSafeInteger(requestedSeed) && requestedSeed > 0) config.seed = requestedSeed;
  const world = createWorld(config);
  void warmUpWorld(world, warmupYears).then(() => startGame(root, setup, { config, world }));
}

function startGame(root: HTMLElement, setup: GameSetup, preloaded?: { config: ReturnType<typeof createDefaultWorldConfig>; world: WorldState }): void {
  const config = preloaded?.config ?? (setup.world
    ? createWorldConfig(setup.world.width, setup.world.height)
    : createDefaultWorldConfig(setup.preset));
  if (setup.world?.worldSeed !== undefined) config.seed = setup.world.worldSeed;
  // A "seed" query parameter replays a world's map and history from the start.
  const requestedSeed = Number(new URLSearchParams(window.location.search).get("seed"));
  if (!preloaded && !setup.world && Number.isSafeInteger(requestedSeed) && requestedSeed > 0) config.seed = requestedSeed;
  console.log("World generation seed:", config.seed);
  const renderer = createRenderer(root);
  setTerritoryEffectsRenderer(renderer.app.renderer);
  const world = preloaded?.world ?? setup.world ?? createWorld(config);
  if (!NATION_PLAY_ENABLED) leavePlayerNation(world);
  setup.onWorldReady?.(world);
  // The dev server exposes the live world so browser scripts can stage scenes.
  if (import.meta.env.DEV) (window as unknown as { __isekaiWorld?: WorldState }).__isekaiWorld = world;
  const nationColor = (id: NationId) => getNationColor(id, world);
  drawMicroRegions(renderer.worldLayers.layers.MicroTerrain, world.microRegions);
  drawMesoBorders(renderer.worldLayers.layers.MesoBorder, world.microRegions);
  drawNationBorders(
    renderer.worldLayers.layers.NationFill,
    world.microRegions,
    world.macroRegions,
    world.nations,
    nationColor,
  );
  drawTerritoryEffects(
    renderer.worldLayers.layers.TerritoryEffects,
    world.microRegions,
    world.macroRegions,
    world.occupation,
    config.width,
    config.height,
    nationColor,
  );
  world.occupation.dirtyMesoIds.clear();
  drawCityCapitalIcons(
    renderer.worldLayers.layers.CityCapitalResourceIcons,
    world.mesoRegions,
    createCitySizeFactor(world),
  );
  /** Draws the unit markers according to the viewer's unit display mode. */
  const redrawUnits = (interpolationMs: number, canAnimate: boolean): void => {
    const layer = renderer.worldLayers.layers.Unit;
    const mode = getUnitDisplayMode();
    layer.visible = mode !== "hidden";
    layer.alpha = mode === "calm" ? CALM_UNIT_ALPHA : 1;
    drawUnits(
      layer,
      renderer.app.renderer,
      mode === "hidden" ? [] : world.units,
      world.mesoRegions,
      nationColor,
      interpolationMs,
      canAnimate && mode === "full",
      mode === "calm" ? CALM_UNIT_SCALE : 1,
    );
  };
  redrawUnits(0, false);
  const capitalFall = createCapitalFallEffect(renderer.worldLayers.layers.FrontPulse);
  const frontierMarkers = createFrontierMarkers(renderer.worldLayers.layers.FrontierMarkers);
  const frontPulse = createFrontPulse(renderer.worldLayers.layers.FrontPulse, nationColor);
  attachRegionHoverUI(renderer, world);
  // Drop stage listeners left over from a previous game before re-attaching controls.
  renderer.app.stage.removeAllListeners("pointertap");
  renderer.worldContainer.mask = null;
  let overviewScale: number | undefined;
  if (!setup.world) {
    const { width, height } = renderer.app.screen;
    const mapWidth = width;
    overviewScale = Math.min(1, mapWidth / world.width, height / world.height);
    const scale = overviewScale * 1.5;
    renderer.worldContainer.scale.set(scale);
    renderer.worldContainer.position.set((mapWidth - world.width * scale) / 2, (height - world.height * scale) / 2);
  }
  attachViewControls(renderer, overviewScale);
  const clock = createSimClock();
  clock.paused = setup.paused ?? false;
  // Development hook so browser checks can inspect and steer the running game.
  if (import.meta.env.DEV) (window as unknown as { __isekai?: unknown }).__isekai = { world, renderer, config, clock };
  const societyPanel = attachSocietyPanel(root, world, clock);
  attachTimeControls(clock);
  const focusNation = createCameraFocus(renderer, world, Math.min(0.5, overviewScale ?? 0.5));
  const updateChronicle = attachChroniclePanel(root, world, clock, focusNation);
  // Left-column panels stack in one container so they never overlap each other.
  const leftColumn = Object.assign(document.createElement("div"), { className: "left-column" });
  root.append(leftColumn);
  const updateRanking = attachRankingPanel(leftColumn, world);
  const updatePower = attachPowerHistoryPanel(leftColumn, world);
  const updateWars = attachWarPanel(leftColumn, world);
  const updateRecords = attachRecordsPanel(leftColumn, world);
  const updateHighlights = attachHighlightsPanel(leftColumn, world, updateChronicle.chronicle, focusNation);
  const updateCommerce = attachCommercePanel(leftColumn, world);
  const updateHubMarkers = attachTradeHubMarkers(renderer.worldLayers.layers.TradeHubs, world, renderer.worldLayers.layers.NationLabels);
  const updateFaithCulture = attachFaithCulturePanel(leftColumn, world);
  const topBar = attachTopBar(root, clock, societyPanel.toggle);
  const societyDrawer = root.querySelector<HTMLElement>("#society-panel");
  if (societyDrawer) bindDrawerState(societyDrawer);
  const rightDocks = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(".map-controls:not(.possession-deck), .chronicle-panel, .chronicle-toast")];
  const frontDebugOverlay = attachFrontDebugOverlay(renderer, world);
  attachImmersiveMode(topBar.element, renderer);
  const cinema = attachCinemaMode(topBar.element, root, renderer, world, updateChronicle.chronicle, Math.min(0.5, overviewScale ?? 0.5), clock);
  if (import.meta.env.DEV) Object.assign((window as unknown as { __isekai: object }).__isekai, { chronicle: updateChronicle.chronicle });
  const timeline = attachTimelinePanel(topBar.element, root, world, updateChronicle.chronicle);
  const playerMap = attachPlayerMap(renderer, world);
  let selectedDistrict: MesoRegionId | null = null;
  let divine: ReturnType<typeof attachDivineControls> | undefined;
  const mapControls = attachMapControls(root, renderer, world, frontDebugOverlay, societyPanel,
    (id) => { selectedDistrict = id; divine?.clickDistrict(id); }, () => redrawUnits(clock.accumulatorMs, false));
  const updatePlayerControls = NATION_PLAY_ENABLED
    ? attachPossessionDeck(root, world, () => selectedDistrict, societyPanel.setEmbedded, societyPanel.openNegotiations)
    : undefined;
  divine = attachDivineControls(root, world, (center, tool) => capitalFall.trigger(center, performance.now(), { ...CAPTURE_STYLE, maxRadius: 60, durationMs: 2400, rings: 2, color: TOOL_COLORS[tool] ?? 0xffffff }), focusNation);
  playerMap.update();
  let previousOwners = new Map(getOwnerByMesoId(world));
  let lastShockwaveVersion = updateChronicle.chronicle.version;
  let lastOccupationVersion = world.occupation.version;
  let lastTerritoryVersion = world.territoryVersion;
  let lastTerrainVersion = world.terrainVersion ?? 0;
  let lastBuildingVersion = world.buildingVersion;
  let lastIconYear = Math.floor(world.time.fastTick / 365);
  let lastBlocTick = -1;

  renderer.app.ticker.add(() => {
    updateSimulation(world, clock, renderer.app.ticker.deltaMS);
    let shouldRedrawIcons = false;
    if ((world.terrainVersion ?? 0) !== lastTerrainVersion) {
      lastTerrainVersion = world.terrainVersion ?? 0;
      drawMicroRegions(renderer.worldLayers.layers.MicroTerrain, world.microRegions);
      drawMesoBorders(renderer.worldLayers.layers.MesoBorder, world.microRegions);
    }
    if (world.territoryVersion !== lastTerritoryVersion) {
      drawNationBorders(
        renderer.worldLayers.layers.NationFill,
        world.microRegions,
        world.macroRegions,
        world.nations,
        nationColor,
      );
      lastTerritoryVersion = world.territoryVersion;
      shouldRedrawIcons = true;
      // A small ping in the new owner's colour shows where land changed hands.
      const owners = getOwnerByMesoId(world);
      let pings = 0;
      for (const region of world.mesoRegions) {
        const owner = owners.get(region.id);
        const before = previousOwners.get(region.id);
        if (owner && before && owner !== before && pings < MAX_CAPTURE_PINGS) { capitalFall.trigger(region.center, performance.now(), { ...CAPTURE_STYLE, color: nationColor(owner) }); pings += 1; }
      }
      previousOwners = new Map(owners);
    }
    if (world.occupation.version !== lastOccupationVersion) {
      drawTerritoryEffects(
        renderer.worldLayers.layers.TerritoryEffects,
        world.microRegions,
        world.macroRegions,
        world.occupation,
        config.width,
        config.height,
        nationColor,
        world.occupation.dirtyMesoIds.size > 0
          ? world.occupation.dirtyMesoIds
          : undefined,
      );
      world.occupation.dirtyMesoIds.clear();
      lastOccupationVersion = world.occupation.version;
      shouldRedrawIcons = true;
    }
    // Cities grow and shrink slowly, so their icons are resized once a year.
    const iconYear = Math.floor(world.time.fastTick / 365);
    if (iconYear !== lastIconYear) {
      lastIconYear = iconYear;
      shouldRedrawIcons = true;
    }
    if (world.buildingVersion !== lastBuildingVersion) {
      lastBuildingVersion = world.buildingVersion;
      shouldRedrawIcons = true;
    }
    if (shouldRedrawIcons) {
      drawCityCapitalIcons(
        renderer.worldLayers.layers.CityCapitalResourceIcons,
        world.mesoRegions,
        createCitySizeFactor(world),
      );
    }
    topBar.update(world.time, clock);
    topBar.setTension(getWorldTension(world));
    if (world.time.fastTick !== lastBlocTick) {
      lastBlocTick = world.time.fastTick;
      const blocs = getWarBlocs(world);
      topBar.setBlocs(blocs ? tr("blocLabel", getNationName(world, blocs.blocs[0].leaderId, "short"), blocs.blocs[0].memberIds.length, getNationName(world, blocs.blocs[1].leaderId, "short"), blocs.blocs[1].memberIds.length) : "");
    }
    topBar.setTechEra(getWorldTechEra(world));
    topBar.setClimate(world.climateEra ?? "temperate");
    if (societyDrawer) yieldDocksToDrawer(societyDrawer, rightDocks());
    // On narrow screens the right docks win the space over the left column.
    if (!document.body.classList.contains("drawer-open")) yieldDockToDocks(leftColumn, rightDocks());
    cinema.update(performance.now());
    timeline.update();
    // A fallen capital gets a shockwave so the viewer notices it even when zoomed out.
    const chronicle = updateChronicle.chronicle;
    if (chronicle.version !== lastShockwaveVersion) {
      for (const entry of chronicle.entries.slice(-(chronicle.version - lastShockwaveVersion))) {
        const capital = entry.kind === "capital-fell" && entry.nationId ? world.nations.find((nation) => nation.id === entry.nationId)?.capitalMesoId : undefined;
        const center = capital ? world.mesoRegions.find((region) => region.id === capital)?.center : undefined;
        if (center) capitalFall.trigger(center, performance.now());
      }
      lastShockwaveVersion = chronicle.version;
    }
    capitalFall.update(performance.now(), renderer.worldContainer.scale.x);
    yieldDockToDocks(cinema.caption, [...rightDocks(), leftColumn]);
    yieldDockToDocks(cinema.card, [...rightDocks(), leftColumn]);
    mapControls.update();
    updatePlayerControls?.();
    divine.update();
    playerMap.update();
    societyPanel.update();
    updateChronicle();
    updateRanking();
    updatePower();
    updateWars();
    updateRecords();
    updateHighlights();
    updateCommerce();
    updateHubMarkers();
    updateFaithCulture();
    frontDebugOverlay.update();
    frontierMarkers.update(world, nationColor);
    frontPulse.update(document.body.classList.contains(FRONT_PULSE_OFF_CLASS) ? [] : listFrontLinks(world), performance.now(), renderer.worldContainer.scale.x);
    redrawUnits(clock.accumulatorMs, getSpeedMultiplier(clock) <= MAX_UNIT_ANIMATION_SPEED);
  });
}
