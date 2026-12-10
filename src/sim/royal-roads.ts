// Royal roads: a prosperous nation at peace links its capital to another of its cities by a road that brings a little trade every year.
import { createPlaceName } from "./commerce-state";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** A road between two districts of one nation. */
export interface RoyalRoad {
  nationId: NationId;
  fromId: MesoRegionId;
  toId: MesoRegionId;
}

/** Treasury a nation needs, the cash a road costs, and the cash it earns each year. */
export const ROAD_MIN_BALANCE = 250;
export const ROAD_COST = 100;
export const ROAD_YEARLY_INCOME = 3;

/** Yearly chance (percent) that an eligible nation builds a road, and the most roads one nation keeps. */
export const ROAD_PERCENT = 6;
export const MAX_ROADS_PER_NATION = 4;

/**
 * Once a year lets roads earn their keep, drops roads whose ends were lost and builds new ones.
 *
 * @param world World to update.
 */
export function updateRoyalRoads(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.roadYear === year) return;
  world.roadYear = year;
  const roads = world.royalRoads ??= [], owners = getOwnerByMesoId(world), regions = getMesoById(world), seed = world.worldSeed ?? 0;
  for (const road of [...roads]) {
    const nation = world.nations.find((item) => item.id === road.nationId);
    if (!nation || !isNationActive(nation) || owners.get(road.fromId) !== road.nationId || owners.get(road.toId) !== road.nationId ||
      world.occupation.mesoById.has(road.fromId) || world.occupation.mesoById.has(road.toId)) { roads.splice(roads.indexOf(road), 1); continue; }
    if (nation.treasury) nation.treasury.balance += ROAD_YEARLY_INCOME;
  }
  for (const nation of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!isNationActive(nation) || !nation.treasury || nation.treasury.balance < ROAD_MIN_BALANCE) continue;
    if (roads.filter((road) => road.nationId === nation.id).length >= MAX_ROADS_PER_NATION) continue;
    if (world.wars.some((war) => war.nationAId === nation.id || war.nationBId === nation.id)) continue;
    if (identityHash(`${seed}:road:${nation.id}:${year}`) % 100 >= ROAD_PERCENT) continue;
    const capitalId = nation.capitalMesoId;
    if (owners.get(capitalId) !== nation.id) continue;
    const targets = [...owners].filter(([id, owner]) => owner === nation.id && id !== capitalId && (regions.get(id)?.building === "city" || regions.get(id)?.building === "port") &&
      !world.occupation.mesoById.has(id) && !roads.some((road) => road.nationId === nation.id && road.toId === id)).map(([id]) => id).sort();
    if (!targets.length) continue;
    const toId = targets[identityHash(`${seed}:road-target:${nation.id}:${year}`) % targets.length]!;
    nation.treasury.balance -= ROAD_COST;
    roads.push({ nationId: nation.id, fromId: capitalId, toId });
    world.roadCount = (world.roadCount ?? 0) + 1;
    recordSimulationEvent(world, { category: "trade", nationIds: [nation.id],
      message: `Royal road: ${getNationName(world, nation.id)} links its capital to ${createPlaceName(world, toId)}.` });
  }
}
