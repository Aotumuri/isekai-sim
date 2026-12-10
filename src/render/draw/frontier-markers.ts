// Draws colony and unclaimed-land names, expeditions at sea and pirate havens on a dedicated map layer.
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { getVisibleEpidemics, getVisibleFlows, getVisibleMarks } from "../../sim/outbreaks";
import { isOverlayOn } from "../overlay-flags";
import { getLostPeakDistricts } from "../../sim/peak-territory";
import { getFamousBattleAge } from "../../sim/famous-battles";
import { getRuinAge, getRuins } from "../../sim/ruins";
import { getDistrictWeather } from "../../sim/district-weather";
import { getColonies } from "../../sim/colonies";
import { COLONY_MAP_MARKER } from "../political-map-data";
import { getExpeditionPosition } from "../../sim/exploration";
import { getFrontierLands } from "../../sim/frontier";
import { getPirateHavens } from "../../sim/piracy";
import { SEA_BATTLE_MARKER_DAYS } from "../../sim/sea-battles";
import { getMesoById, getOwnerByMesoId } from "../../sim/world-cache";
import type { NationId } from "../../worldgen/nation";
import type { WorldState } from "../../sim/world-state";

const WILD_NAME = 0xe3ead2;

/** Trade volume between two nations above which a golden route line joins their capitals. */
const TRADE_ROUTE_MIN_VOLUME = 40;

/** Most golden route lines drawn at once, so the map stays readable. */
const TRADE_ROUTE_MAX_LINES = 8;

/** Domestic unrest above which a capital shows a warning ring. */
const UNREST_RING_PRESSURE = 70;

/** Most story marks (arrows, rings) drawn at once, newest first. */
const MAX_DRAWN_MARKS = 14;
const PIRATE_RED = 0xd8342b;
const OUTLINE = 0x000000;

/** Handle returned by createFrontierMarkers. */
export interface FrontierMarkers {
  /** Redraws the markers from the current world. */
  update(world: WorldState, nationColor: (id: NationId) => number): void;
}

/**
 * Creates the frontier marker drawer on a layer.
 *
 * @param layer Layer that holds the markers.
 * @returns A handle whose update redraws them each frame.
 */
export function createFrontierMarkers(layer: Container): FrontierMarkers {
  const graphics = new Graphics();
  const names = new Container();
  layer.addChild(graphics, names);
  let nameKey = "";
  // Rebuilds the name labels whenever the lands, their discoverers or the colonies change.
  const syncLandLabels = (world: WorldState, regions: ReturnType<typeof getMesoById>, nationColor: (id: NationId) => number): void => {
    const entries: { text: string; x: number; y: number; color: number; bold: boolean }[] = [];
    const colonyByLand = new Map(getColonies(world).map((colony) => [colony.landId, colony]));
    for (const land of getFrontierLands(world)) {
      const colony = colonyByLand.get(land.id);
      // Unclaimed land is left unpainted; only a land that someone has sighted is named.
      if (!colony && (land.settledBy || !land.discoveredBy.length)) continue;
      const centers = land.regionIds.map((id) => regions.get(id)?.center).filter((center) => !!center);
      if (!centers.length) continue;
      const x = centers.reduce((sum, center) => sum + center!.x, 0) / centers.length;
      const y = centers.reduce((sum, center) => sum + center!.y, 0) / centers.length;
      entries.push(colony
        ? { text: `${COLONY_MAP_MARKER} ${land.name}`, x, y, color: nationColor(colony.ownerId), bold: true }
        : { text: land.name, x, y, color: WILD_NAME, bold: false });
    }
    const key = entries.map((entry) => `${entry.text}@${Math.round(entry.x)},${Math.round(entry.y)}#${entry.color}`).join("|");
    if (key !== nameKey) {
      nameKey = key;
      for (const old of names.removeChildren()) old.destroy();
      for (const entry of entries) {
        const label = new Text(entry.text, new TextStyle({ fontFamily: "Georgia, serif", fontSize: 12, fontStyle: entry.bold ? "normal" : "italic",
          fontWeight: entry.bold ? "700" : "400", fill: entry.color, stroke: 0x132237, strokeThickness: 3 }));
        label.anchor.set(0.5);
        label.position.set(entry.x, entry.y);
        label.resolution = 2;
        label.eventMode = "none";
        names.addChild(label);
      }
    }
    // Keep the names a readable size at every zoom.
    const zoom = layer.worldTransform.a || 1;
    for (const label of names.children) label.scale.set(Math.max(0.6, Math.min(1.4, 1 / zoom)));
  };
  return {
    update(world, nationColor) {
      graphics.clear();
      drawSandboxMarkers(graphics, world, nationColor, Math.max(1, Math.min(3, 1 / (layer.worldTransform.a || 1))));
      if (!world.frontier) return;
      const regions = getMesoById(world);
      syncLandLabels(world, regions, nationColor);
      for (const trip of world.frontier.expeditions) {
        const position = getExpeditionPosition(world, trip);
        const from = regions.get(trip.fromRegionId)?.center;
        const land = world.frontier.lands.get(trip.landId);
        const to = land ? regions.get(land.regionIds[0]!)?.center : undefined;
        if (!position || !from || !to) continue;
        const color = nationColor(trip.nationId);
        graphics.lineStyle(1, color, 0.45);
        graphics.moveTo(from.x, from.y);
        graphics.lineTo(position.x, position.y);
        graphics.lineStyle(1.5, OUTLINE, 1);
        graphics.beginFill(color, 1);
        graphics.drawPolygon([position.x - 7, position.y + 5, position.x + 7, position.y + 5, position.x + 4, position.y - 5, position.x - 4, position.y - 5]);
        graphics.endFill();
      }
      for (const battle of world.frontier.seaBattles ?? []) {
        const age = (world.time.fastTick - battle.tick) / SEA_BATTLE_MARKER_DAYS;
        const center = regions.get(battle.seaId)?.center;
        if (!center || age < 0 || age > 1) continue;
        const color = nationColor(battle.winnerId);
        const radius = 10 + 26 * age;
        graphics.lineStyle(3, color, 1 - age);
        graphics.drawCircle(center.x, center.y, radius);
        graphics.lineStyle(2.5, 0xffffff, 1 - age);
        graphics.moveTo(center.x - 9, center.y - 9);
        graphics.lineTo(center.x + 9, center.y + 9);
        graphics.moveTo(center.x + 9, center.y - 9);
        graphics.lineTo(center.x - 9, center.y + 9);
      }
      for (const haven of getPirateHavens(world)) {
        const sea = regions.get(haven.seaId)?.center;
        if (!sea) continue;
        const radius = 8 + Math.min(8, haven.strength);
        graphics.lineStyle(3, PIRATE_RED, 1);
        graphics.moveTo(sea.x - radius, sea.y - radius);
        graphics.lineTo(sea.x + radius, sea.y + radius);
        graphics.moveTo(sea.x + radius, sea.y - radius);
        graphics.lineTo(sea.x - radius, sea.y + radius);
      }
    },
  };
}

const WEATHER_COLORS = { drought: 0xe0b040, rain: 0x4a90d9, blizzard: 0xdff3ff } as const;

// Draws painted weather as translucent discs, ruins as broken pillars.
/** Draws the sandbox map overlays; `boost` thickens thin lines and rings when the map is zoomed out. */
function drawSandboxMarkers(graphics: Graphics, world: WorldState, nationColor: (id: NationId) => number, boost = 1): void {
  const regions = getMesoById(world);
  const nations = new Map(world.nations.map((nation) => [nation.id, nation]));
  for (const id of world.districtWeather?.keys() ?? []) {
    const weather = getDistrictWeather(world, id);
    const center = regions.get(id)?.center;
    if (!weather || !center) continue;
    graphics.lineStyle(0);
    graphics.beginFill(WEATHER_COLORS[weather.kind], 0.28);
    graphics.drawCircle(center.x, center.y, 16);
    graphics.endFill();
  }
  // Epidemics tint the districts of the stricken nation green; refugee flows are arrows between districts.
  const owners = getOwnerByMesoId(world);
  for (const { epidemic, age } of getVisibleEpidemics(world)) {
    graphics.lineStyle(0);
    graphics.beginFill(0x7ad03a, 0.3 * (1 - age));
    for (const [id, owner] of owners) {
      const center = owner === epidemic.nationId ? regions.get(id)?.center : undefined;
      if (center) graphics.drawCircle(center.x, center.y, 9);
    }
    graphics.endFill();
  }
  for (const { flow, age } of getVisibleFlows(world)) {
    const from = regions.get(flow.fromId)?.center, to = regions.get(flow.toId)?.center;
    if (!from || !to) continue;
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const ux = (to.x - from.x) / length, uy = (to.y - from.y) / length;
    graphics.lineStyle(2, 0xffe28a, 0.85 * (1 - age));
    graphics.moveTo(from.x, from.y);
    graphics.lineTo(to.x, to.y);
    graphics.moveTo(to.x, to.y);
    graphics.lineTo(to.x - ux * 8 - uy * 4, to.y - uy * 8 + ux * 4);
    graphics.moveTo(to.x, to.y);
    graphics.lineTo(to.x - ux * 8 + uy * 4, to.y - uy * 8 - ux * 4);
  }
  // Restless capitals: a pulsing red ring warns that a nation is close to revolution.
  if (isOverlayOn("unrestRings")) for (const [id, state] of world.domesticUnrest?.byNationId ?? []) {
    if (state.pressure < UNREST_RING_PRESSURE) continue;
    const center = regions.get(nations.get(id)?.capitalMesoId as never)?.center;
    if (!center) continue;
    graphics.lineStyle(2.5, 0xff3b2a, 0.55 + 0.35 * Math.sin(world.time.fastTick / 6));
    graphics.drawCircle(center.x, center.y, 18 + (state.pressure - UNREST_RING_PRESSURE) / 4);
  }
  // Peak ghosts: small hollow rings in a nation's colour over the lands it held at its peak and has since lost.
  let ghostBudget = 400;
  if (isOverlayOn("peakGhosts")) for (const nation of world.nations) {
    if (ghostBudget <= 0) break;
    const lost = getLostPeakDistricts(world, nation.id);
    if (!lost.length) continue;
    graphics.lineStyle(2, nationColor(nation.id), 0.75);
    for (const id of lost) {
      const center = ghostBudget-- > 0 ? regions.get(id)?.center : undefined;
      if (center) graphics.drawCircle(center.x, center.y, 7);
    }
  }
  // Trade routes: faint golden lines between the capitals of nations that trade heavily.
  const capitals = new Map(world.nations.map((nation) => [nation.id, regions.get(nation.capitalMesoId)?.center]));
  const busiestRoutes = isOverlayOn("tradeLines") ? [...world.commerce?.partnerVolume ?? []].filter(([, volume]) => volume >= TRADE_ROUTE_MIN_VOLUME)
    .sort(([, x], [, y]) => y - x).slice(0, TRADE_ROUTE_MAX_LINES) : [];
  for (const [key, volume] of busiestRoutes) {
    const [a, b] = key.split("|") as [NationId, NationId];
    const from = capitals.get(a), to = capitals.get(b);
    if (!from || !to) continue;
    graphics.lineStyle(Math.min(5, 1 + Math.log10(volume / TRADE_ROUTE_MIN_VOLUME) * 2.5), 0xffd35a, 0.4);
    graphics.moveTo(from.x, from.y);
    graphics.lineTo(to.x, to.y);
  }
  // Old capitals: a hollow ghost star where a seat of government used to be.
  for (const old of isOverlayOn("capitalTrail") ? world.oldCapitals ?? [] : []) {
    const center = regions.get(old.districtId)?.center;
    if (!center) continue;
    graphics.lineStyle(2, 0xffffff, 0.9);
    for (let point = 0; point < 10; point += 1) {
      const radius = point % 2 === 0 ? 12 : 5, angle = -Math.PI / 2 + point * Math.PI / 5;
      const x = center.x + Math.cos(angle) * radius, y = center.y + Math.sin(angle) * radius;
      if (point === 0) graphics.moveTo(x, y); else graphics.lineTo(x, y);
    }
    graphics.closePath();
  }
  // Fires glow orange over a capital; raids are red arrows from the hungry capital to its victim.
  for (const { mark, age } of isOverlayOn("eventMarks") ? getVisibleMarks(world).slice(-MAX_DRAWN_MARKS) : []) {
    const from = regions.get(mark.fromId)?.center;
    if (!from) continue;
    if (mark.kind === "fire") {
      graphics.lineStyle(0);
      graphics.beginFill(0xff7a1a, 0.5 * (1 - age));
      graphics.drawCircle(from.x, from.y, 22 + age * 10);
      graphics.endFill();
      graphics.beginFill(0xffd35a, 0.7 * (1 - age));
      graphics.drawCircle(from.x, from.y, 10);
      graphics.endFill();
      continue;
    }
    if (mark.kind === "coup") {
      // A violet starburst: the government has been overthrown at the capital.
      graphics.lineStyle(3 * boost, 0xb04aff, 0.9 * (1 - age));
      for (let spoke = 0; spoke < 8; spoke++) {
        const angle = spoke * Math.PI / 4;
        graphics.moveTo(from.x + Math.cos(angle) * 8 * boost, from.y + Math.sin(angle) * 8 * boost);
        graphics.lineTo(from.x + Math.cos(angle) * 18 * boost, from.y + Math.sin(angle) * 18 * boost);
      }
      continue;
    }
    if (mark.kind === "resist") {
      // A white double ring with a bar: a government that will not yield.
      graphics.lineStyle(3 * boost, 0xffffff, 0.9 * (1 - age));
      graphics.drawCircle(from.x, from.y, 14 * boost);
      graphics.drawCircle(from.x, from.y, 21 * boost);
      graphics.moveTo(from.x - 7 * boost, from.y); graphics.lineTo(from.x + 7 * boost, from.y);
      continue;
    }
    if (mark.kind === "famine") {
      // A withered brown ring with an X: hunger has taken hold of the capital.
      graphics.lineStyle(3 * boost, 0x9a6a2a, 0.85 * (1 - age));
      graphics.drawCircle(from.x, from.y, 18 * boost);
      graphics.moveTo(from.x - 8 * boost, from.y - 8 * boost); graphics.lineTo(from.x + 8 * boost, from.y + 8 * boost);
      graphics.moveTo(from.x + 8 * boost, from.y - 8 * boost); graphics.lineTo(from.x - 8 * boost, from.y + 8 * boost);
      continue;
    }
    if (mark.kind === "flood") {
      // Blue ripples: water has swamped the district.
      graphics.lineStyle(3 * boost, 0x3a9bff, 0.85 * (1 - age));
      for (const row of [-7, 0, 7]) {
        graphics.moveTo(from.x - 14 * boost, from.y + row * boost);
        graphics.quadraticCurveTo(from.x - 7 * boost, from.y + (row - 6) * boost, from.x, from.y + row * boost);
        graphics.quadraticCurveTo(from.x + 7 * boost, from.y + (row + 6) * boost, from.x + 14 * boost, from.y + row * boost);
      }
      continue;
    }
    if (mark.kind === "quake") {
      // A dark zigzag crack: the ground has split.
      graphics.lineStyle(3 * boost, 0x4a3a2a, 0.9 * (1 - age));
      graphics.moveTo(from.x - 14 * boost, from.y - 10 * boost);
      graphics.lineTo(from.x - 4 * boost, from.y - 2 * boost); graphics.lineTo(from.x - 8 * boost, from.y + 4 * boost);
      graphics.lineTo(from.x + 4 * boost, from.y + 6 * boost); graphics.lineTo(from.x + 14 * boost, from.y + 12 * boost);
      continue;
    }
    if (mark.kind === "freecity") {
      graphics.lineStyle(3, 0xffd35a, 0.9 * (1 - age));
      graphics.drawCircle(from.x, from.y, 20 + age * 8);
      graphics.drawCircle(from.x, from.y, 12);
      continue;
    }
    const to = mark.toId ? regions.get(mark.toId)?.center : undefined;
    if (!to) continue;
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const ux = (to.x - from.x) / length, uy = (to.y - from.y) / length;
    const color = mark.kind === "plague" ? 0x7ad03a : mark.kind === "move" ? 0x4aa8ff : mark.kind === "pilgrim" ? 0xffe08a : mark.kind === "treaty" ? 0xffffff : 0xff4a3a;
    graphics.lineStyle((mark.kind === "treaty" ? 2 : 3) * boost, color, 0.8 * (1 - age));
    graphics.moveTo(from.x, from.y);
    graphics.lineTo(to.x, to.y);
    if (mark.kind === "treaty") {
      graphics.drawCircle(from.x, from.y, 14);
      graphics.drawCircle(to.x, to.y, 14);
      continue;
    }
    graphics.lineTo(to.x - ux * 14 - uy * 7, to.y - uy * 14 + ux * 7);
    graphics.moveTo(to.x, to.y);
    graphics.lineTo(to.x - ux * 14 + uy * 7, to.y - uy * 14 - ux * 7);
  }
  // Arms races: a dashed red line between the two capitals, bolder as the race escalates.
  for (const race of isOverlayOn("armsLines") ? world.armsRaces?.list ?? [] : []) {
    const from = regions.get(nations.get(race.nationAId)?.capitalMesoId as never)?.center, to = regions.get(nations.get(race.nationBId)?.capitalMesoId as never)?.center;
    if (!from || !to) continue;
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    graphics.lineStyle(1.5 + race.level * 0.8, 0xd8342b, 0.8);
    for (let at = 0; at < length; at += 18) {
      const end = Math.min(length, at + 9);
      graphics.moveTo(from.x + (to.x - from.x) * at / length, from.y + (to.y - from.y) * at / length);
      graphics.lineTo(from.x + (to.x - from.x) * end / length, from.y + (to.y - from.y) * end / length);
    }
  }
  // Eternal rivalries: a solid dark line with a red core between the two capitals.
  for (const rivalry of isOverlayOn("armsLines") ? world.rivalries?.list ?? [] : []) {
    const from = regions.get(nations.get(rivalry.nationAId)?.capitalMesoId as never)?.center, to = regions.get(nations.get(rivalry.nationBId)?.capitalMesoId as never)?.center;
    if (!from || !to) continue;
    graphics.lineStyle(6 * boost, 0x101820, 0.7);
    graphics.moveTo(from.x, from.y); graphics.lineTo(to.x, to.y);
    graphics.lineStyle(2.5 * boost, 0xd8342b, 0.95);
    graphics.moveTo(from.x, from.y); graphics.lineTo(to.x, to.y);
  }
  // Border forts: a small dark square with a light outline on the frontier district.
  if (isOverlayOn("armsLines")) {
    for (const fort of world.borderForts ?? []) {
      const at = regions.get(fort.districtId)?.center;
      if (!at) continue;
      const r = 5 * boost;
      graphics.lineStyle(1.5 * boost, 0xf0e6d2, 0.95);
      graphics.beginFill(0x3a2a1a, 0.95);
      graphics.drawRect(at.x - r, at.y - r, r * 2, r * 2);
      graphics.endFill();
    }
  }
  // Border markets: an orange diamond on the host district.
  if (isOverlayOn("publicWorks")) {
    for (const market of world.borderMarkets ?? []) {
      const at = regions.get(market.districtId)?.center;
      if (!at) continue;
      const r = 5.5 * boost;
      graphics.lineStyle(1.2 * boost, 0x3a2a1a, 0.95);
      graphics.beginFill(0xf29b38, 0.95);
      graphics.drawPolygon([at.x, at.y - r, at.x + r, at.y, at.x, at.y + r, at.x - r, at.y]);
      graphics.endFill();
    }
  }
  // Stone bridges: a short brown bar with railings across the river district.
  if (isOverlayOn("publicWorks")) {
    for (const id of world.bridges ?? []) {
      const at = regions.get(id)?.center;
      if (!at) continue;
      const w = 7 * boost;
      graphics.lineStyle(1.2 * boost, 0x3a2a1a, 0.95);
      graphics.beginFill(0xb08a5a, 0.95);
      graphics.drawRect(at.x - w, at.y - 2.5 * boost, w * 2, 5 * boost);
      graphics.endFill();
    }
  }
  // Monasteries: a small white circle with a dark outline.
  if (isOverlayOn("publicWorks")) {
    for (const id of world.monasteries ?? []) {
      const at = regions.get(id)?.center;
      if (!at) continue;
      graphics.lineStyle(1.5 * boost, 0x3a2a1a, 0.95);
      graphics.beginFill(0xffffff, 0.95);
      graphics.drawCircle(at.x, at.y, 4.5 * boost);
      graphics.endFill();
    }
  }
  // Lighthouses: a pale yellow triangle on the port district.
  if (isOverlayOn("publicWorks")) {
    for (const id of world.lighthouses ?? []) {
      const at = regions.get(id)?.center;
      if (!at) continue;
      const r = 5 * boost;
      graphics.lineStyle(1.2 * boost, 0x3a2a1a, 0.95);
      graphics.beginFill(0xfff2a0, 0.95);
      graphics.drawPolygon([at.x, at.y - r, at.x - r, at.y + r, at.x + r, at.y + r]);
      graphics.endFill();
    }
  }
  // Royal roads: a thin tan line from the capital to the linked city.
  if (isOverlayOn("allianceLines")) {
    for (const road of world.royalRoads ?? []) {
      const from = regions.get(road.fromId)?.center, to = regions.get(road.toId)?.center;
      if (!from || !to) continue;
      graphics.lineStyle(2.5 * boost, 0xd9a24a, 0.95);
      graphics.moveTo(from.x, from.y); graphics.lineTo(to.x, to.y);
    }
  }
  // Sister cities: a thin cyan line with a dot at each end between the twinned cities.
  if (isOverlayOn("allianceLines")) {
    for (const twin of world.sisterCities ?? []) {
      const from = regions.get(twin.districtAId)?.center, to = regions.get(twin.districtBId)?.center;
      if (!from || !to) continue;
      graphics.lineStyle(1.5 * boost, 0x5fd8e8, 0.8);
      graphics.moveTo(from.x, from.y); graphics.lineTo(to.x, to.y);
      graphics.drawCircle(from.x, from.y, 3 * boost); graphics.drawCircle(to.x, to.y, 3 * boost);
    }
  }
  // Captured relics: a small gold diamond beside the holder's capital for each relic taken from another nation.
  if (isOverlayOn("eventMarks")) {
    const shown = new Map<string, number>();
    for (const [origin, holder] of world.relicHolders ?? []) {
      if (origin === holder) continue;
      const center = regions.get(nations.get(holder)?.capitalMesoId as never)?.center;
      if (!center) continue;
      const index = shown.get(holder) ?? 0;
      shown.set(holder, index + 1);
      const x = center.x + (12 + index * 9) * boost, y = center.y - 12 * boost, r = 4.5 * boost;
      graphics.lineStyle(1.5 * boost, 0x6b4a00, 0.95);
      graphics.beginFill(0xffd35a, 0.95);
      graphics.moveTo(x, y - r); graphics.lineTo(x + r, y); graphics.lineTo(x, y + r); graphics.lineTo(x - r, y); graphics.closePath();
      graphics.endFill();
    }
  }
  // Border walls: a thick stone-grey bar across the middle of the rivals' line.
  for (const wall of isOverlayOn("armsLines") ? world.borderWalls ?? [] : []) {
    const from = regions.get(nations.get(wall.builderId)?.capitalMesoId as never)?.center, to = regions.get(nations.get(wall.rivalId)?.capitalMesoId as never)?.center;
    if (!from || !to) continue;
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const px = -(to.y - from.y) / length, py = (to.x - from.x) / length;
    const mx = from.x + (to.x - from.x) * 0.4, my = from.y + (to.y - from.y) * 0.4;
    graphics.lineStyle(10 * boost, 0xc4c8ce, 1);
    graphics.moveTo(mx - px * 24 * boost, my - py * 24 * boost); graphics.lineTo(mx + px * 24 * boost, my + py * 24 * boost);
  }
  // Alliances (green) and royal marriages (pink): a thin line with a dot at each end between the capitals.
  if (isOverlayOn("allianceLines")) {
    for (const relation of world.diplomacy?.relations.values() ?? []) {
      const active = (type: string) => relation.treaties.some((treaty) => treaty.type === type && treaty.expiresAtSlowTick > world.time.slowTick);
      const isAllied = active("alliance"), isWed = active("dynastic");
      if (!isAllied && !isWed) continue;
      const from = regions.get(nations.get(relation.nationAId)?.capitalMesoId as never)?.center, to = regions.get(nations.get(relation.nationBId)?.capitalMesoId as never)?.center;
      if (!from || !to) continue;
      graphics.lineStyle(2 * boost, isAllied ? 0x3fbf6a : 0xe08ac8, Math.min(0.95, 0.65 + boost * 0.1));
      graphics.moveTo(from.x, from.y);
      graphics.lineTo(to.x, to.y);
      graphics.drawCircle(from.x, from.y, 4 * boost);
      graphics.drawCircle(to.x, to.y, 4 * boost);
    }
  }
  // Famous battles: crossed swords that fade over twenty-five years.
  for (const battle of isOverlayOn("battleMarks") ? world.famousBattles ?? [] : []) {
    const center = regions.get(battle.mesoId)?.center;
    const age = getFamousBattleAge(world, battle);
    if (!center || age >= 1) continue;
    const fade = 1 - age * 0.6;
    graphics.lineStyle(7, 0x101820, 0.7 * fade);
    graphics.moveTo(center.x - 12, center.y - 12);
    graphics.lineTo(center.x + 12, center.y + 12);
    graphics.moveTo(center.x + 12, center.y - 12);
    graphics.lineTo(center.x - 12, center.y + 12);
    graphics.lineStyle(3.5, 0xffd35a, fade);
    graphics.moveTo(center.x - 12, center.y - 12);
    graphics.lineTo(center.x + 12, center.y + 12);
    graphics.moveTo(center.x + 12, center.y - 12);
    graphics.lineTo(center.x - 12, center.y + 12);
    graphics.lineStyle(2.5, 0xd8342b, fade);
    graphics.drawCircle(center.x, center.y, 16);
  }
  // Ruins: three broken pillars that fade as the memory of the nation does.
  for (const ruin of getRuins(world)) {
    const center = regions.get(ruin.districtId)?.center;
    if (!center) continue;
    const alpha = 0.85 * (1 - getRuinAge(world, ruin));
    graphics.lineStyle(0);
    graphics.beginFill(0xb9b2a0, alpha);
    graphics.drawRect(center.x - 8, center.y - 5, 4, 10);
    graphics.drawRect(center.x - 2, center.y - 9, 4, 14);
    graphics.drawRect(center.x + 4, center.y - 3, 4, 8);
    graphics.endFill();
  }
}
