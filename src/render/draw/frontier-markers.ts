// Draws unclaimed lands, colonies, expeditions at sea and pirate havens on a dedicated map layer.
import { Graphics, type Container } from "pixi.js";
import { getColonies } from "../../sim/colonies";
import { getExpeditionPosition } from "../../sim/exploration";
import { getFrontierLands } from "../../sim/frontier";
import { getPirateHavens } from "../../sim/piracy";
import { SEA_BATTLE_MARKER_DAYS } from "../../sim/sea-battles";
import { getMesoById } from "../../sim/world-cache";
import type { NationId } from "../../worldgen/nation";
import type { WorldState } from "../../sim/world-state";

const WILD_UNKNOWN = 0x9aa0a8;
const WILD_KNOWN = 0xb6e08a;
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
  layer.addChild(graphics);
  return {
    update(world, nationColor) {
      graphics.clear();
      if (!world.frontier) return;
      const regions = getMesoById(world);
      for (const land of getFrontierLands(world)) {
        if (land.settledBy) continue;
        const color = land.discoveredBy.length ? WILD_KNOWN : WILD_UNKNOWN;
        for (const id of land.regionIds) {
          const center = regions.get(id)?.center;
          if (!center) continue;
          graphics.lineStyle(2, color, 0.9);
          graphics.beginFill(color, 0.18);
          graphics.drawCircle(center.x, center.y, 16);
          graphics.endFill();
        }
      }
      for (const colony of getColonies(world)) {
        const center = regions.get(colony.regionIds[0]!)?.center;
        if (!center) continue;
        const size = 8 + colony.level * 2;
        graphics.lineStyle(1.5, OUTLINE, 1);
        graphics.beginFill(nationColor(colony.ownerId), 1);
        graphics.drawRect(center.x - size / 2, center.y - size * 1.6, size, size * 0.7);
        graphics.endFill();
        graphics.moveTo(center.x - size / 2, center.y - size * 1.6);
        graphics.lineTo(center.x - size / 2, center.y - size * 0.2);
      }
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
