// Border walls: a rich nation locked in an eternal rivalry raises a great wall toward its rival, cooling the feud's tension for as long as the wall stands.
import { getRelation } from "./diplomacy";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** A wall raised by one nation against its rival. */
export interface BorderWall {
  builderId: NationId;
  rivalId: NationId;
}

/** Treasury a builder needs and the cash the wall costs. */
export const WALL_MIN_BALANCE = 800;
export const WALL_COST = 400;

/** Tension removed once when the wall is finished, and per year while it stands. */
export const WALL_TENSION_RELIEF = 10;
export const WALL_TENSION_PER_YEAR = 3;

/**
 * Once a year raises walls for the richer side of each eternal rivalry, and keeps standing walls cooling the feud.
 *
 * @param world World to update.
 */
export function updateBorderWalls(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.wallYear === year) return;
  world.wallYear = year;
  const walls = world.borderWalls ??= [];
  const rivalries = world.rivalries?.list ?? [];
  // A wall outlives neither its rivalry nor its builder.
  for (const wall of [...walls]) {
    const builder = world.nations.find((nation) => nation.id === wall.builderId);
    const standing = builder && isNationActive(builder) && rivalries.some((rivalry) =>
      (rivalry.nationAId === wall.builderId && rivalry.nationBId === wall.rivalId) || (rivalry.nationBId === wall.builderId && rivalry.nationAId === wall.rivalId));
    if (!standing) { walls.splice(walls.indexOf(wall), 1); continue; }
    const relation = getRelation(world, wall.builderId, wall.rivalId);
    relation.tension = Math.max(0, relation.tension - WALL_TENSION_PER_YEAR);
  }
  for (const rivalry of rivalries) {
    if (walls.some((wall) => (wall.builderId === rivalry.nationAId && wall.rivalId === rivalry.nationBId) || (wall.builderId === rivalry.nationBId && wall.rivalId === rivalry.nationAId))) continue;
    const sides = [rivalry.nationAId, rivalry.nationBId].map((id) => world.nations.find((nation) => nation.id === id)!).filter(Boolean)
      .sort((a, b) => (b.treasury?.balance ?? 0) - (a.treasury?.balance ?? 0) || a.id.localeCompare(b.id));
    const builder = sides[0], rival = sides[1];
    if (!builder?.treasury || !rival || builder.treasury.balance < WALL_MIN_BALANCE) continue;
    if (world.wars.some((war) => war.nationAId === builder.id || war.nationBId === builder.id)) continue;
    builder.treasury.balance -= WALL_COST;
    const relation = getRelation(world, builder.id, rival.id);
    relation.tension = Math.max(0, relation.tension - WALL_TENSION_RELIEF);
    walls.push({ builderId: builder.id, rivalId: rival.id });
    recordSimulationEvent(world, { category: "politics", nationIds: [builder.id, rival.id],
      message: `Great wall: ${getNationName(world, builder.id)} raises a wall against ${getNationName(world, rival.id)}.` });
  }
}
