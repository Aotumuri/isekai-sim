// Draws colony and unclaimed-land names, expeditions at sea and pirate havens on a dedicated map layer.
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { getRuinAge, getRuins } from "../../sim/ruins";
import { getMonsters } from "../../sim/creatures";
import { getDistrictWeather } from "../../sim/district-weather";
import { getColonies } from "../../sim/colonies";
import { COLONY_MAP_MARKER } from "../political-map-data";
import { getExpeditionPosition } from "../../sim/exploration";
import { getFrontierLands } from "../../sim/frontier";
import { getPirateHavens } from "../../sim/piracy";
import { SEA_BATTLE_MARKER_DAYS } from "../../sim/sea-battles";
import { getMesoById } from "../../sim/world-cache";
import type { NationId } from "../../worldgen/nation";
import type { WorldState } from "../../sim/world-state";

const WILD_NAME = 0xe3ead2;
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
      drawSandboxMarkers(graphics, world);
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

const MONSTER_PURPLE = 0x9a1fd6;
const WEATHER_COLORS = { drought: 0xe0b040, rain: 0x4a90d9, blizzard: 0xdff3ff } as const;

// Draws painted weather as translucent discs, ruins as broken pillars and monsters as purple spiked diamonds.
function drawSandboxMarkers(graphics: Graphics, world: WorldState): void {
  const regions = getMesoById(world);
  for (const id of world.districtWeather?.keys() ?? []) {
    const weather = getDistrictWeather(world, id);
    const center = regions.get(id)?.center;
    if (!weather || !center) continue;
    graphics.lineStyle(0);
    graphics.beginFill(WEATHER_COLORS[weather.kind], 0.28);
    graphics.drawCircle(center.x, center.y, 16);
    graphics.endFill();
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
  for (const monster of getMonsters(world)) {
    const center = regions.get(monster.districtId)?.center;
    if (!center) continue;
    // A slow pulsing aura and four spikes make the beast stand out from unit markers.
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 350 + monster.id);
    graphics.lineStyle(2, MONSTER_PURPLE, 0.25 + 0.5 * pulse);
    graphics.drawCircle(center.x, center.y, 13 + 5 * pulse);
    graphics.lineStyle(2, MONSTER_PURPLE, 1);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      graphics.moveTo(center.x + dx * 8, center.y + dy * 8);
      graphics.lineTo(center.x + dx * 15, center.y + dy * 15);
    }
    graphics.lineStyle(2, OUTLINE, 1);
    graphics.beginFill(MONSTER_PURPLE, 1);
    graphics.drawPolygon([center.x, center.y - 10, center.x + 7, center.y, center.x, center.y + 10, center.x - 7, center.y]);
    graphics.endFill();
  }
}
