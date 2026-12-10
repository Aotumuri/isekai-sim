// Sister cities: friendly neighbours twin a city on each side of the border, and the bond keeps warming their ties until war breaks it.
import { createPlaceName } from "./commerce-state";
import { getRelation } from "./diplomacy";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getAdjacentNationPairs, getMesoById, getOwnerByMesoId } from "./world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Two twinned cities. */
export interface SisterCities {
  nationAId: NationId;
  nationBId: NationId;
  districtAId: MesoRegionId;
  districtBId: MesoRegionId;
}

/** Opinion a neighbouring pair needs to twin cities, the yearly chance (percent) that they do, and the opinion the bond adds each year. */
export const TWIN_MIN_OPINION = 30;
export const TWIN_PERCENT = 6;
export const TWIN_OPINION_PER_YEAR = 1;

/** Most twinnings alive at once. */
export const MAX_TWINNINGS = 8;

function isAtWarWith(world: WorldState, a: NationId, b: NationId): boolean {
  return world.wars.some((war) => (war.nationAId === a && war.nationBId === b) || (war.nationAId === b && war.nationBId === a));
}

/**
 * Once a year warms existing twinnings, ends broken ones and twins cities of friendly neighbours.
 *
 * @param world World to update.
 */
export function updateSisterCities(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.twinYear === year) return;
  world.twinYear = year;
  const twins = world.sisterCities ??= [], owners = getOwnerByMesoId(world), regions = getMesoById(world), seed = world.worldSeed ?? 0;
  for (const twin of [...twins]) {
    const alive = [twin.nationAId, twin.nationBId].every((id) => { const nation = world.nations.find((item) => item.id === id); return !!nation && isNationActive(nation); });
    const held = owners.get(twin.districtAId) === twin.nationAId && owners.get(twin.districtBId) === twin.nationBId &&
      regions.get(twin.districtAId)?.building && regions.get(twin.districtBId)?.building;
    if (!alive || !held || isAtWarWith(world, twin.nationAId, twin.nationBId)) { twins.splice(twins.indexOf(twin), 1); continue; }
    const relation = getRelation(world, twin.nationAId, twin.nationBId);
    relation.opinion = Math.min(100, relation.opinion + TWIN_OPINION_PER_YEAR);
  }
  if (twins.length >= MAX_TWINNINGS) return;
  for (const [aId, bId] of [...getAdjacentNationPairs(world)].sort(([a1, b1], [a2, b2]) => (a1 + b1 < a2 + b2 ? -1 : 1))) {
    if (twins.length >= MAX_TWINNINGS) break;
    const a = world.nations.find((nation) => nation.id === aId), b = world.nations.find((nation) => nation.id === bId);
    if (!a || !b || !isNationActive(a) || !isNationActive(b) || isAtWarWith(world, aId, bId)) continue;
    if (twins.some((twin) => (twin.nationAId === aId && twin.nationBId === bId) || (twin.nationAId === bId && twin.nationBId === aId))) continue;
    if (getRelation(world, aId, bId).opinion < TWIN_MIN_OPINION || identityHash(`${seed}:twin:${aId}:${bId}:${year}`) % 100 >= TWIN_PERCENT) continue;
    const cityOf = (nationId: NationId): MesoRegionId[] => [...owners].filter(([id, owner]) => owner === nationId && regions.get(id)?.building).map(([id]) => id).sort();
    const citiesA = cityOf(aId), citiesB = cityOf(bId);
    if (!citiesA.length || !citiesB.length) continue;
    const districtAId = citiesA[identityHash(`${seed}:twin-a:${aId}:${year}`) % citiesA.length]!;
    const districtBId = citiesB[identityHash(`${seed}:twin-b:${bId}:${year}`) % citiesB.length]!;
    twins.push({ nationAId: aId, nationBId: bId, districtAId, districtBId });
    world.twinCount = (world.twinCount ?? 0) + 1;
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [aId, bId],
      message: `Sister cities: ${createPlaceName(world, districtAId)} of ${getNationName(world, aId)} and ${createPlaceName(world, districtBId)} of ${getNationName(world, bId)} pledge friendship.` });
  }
}
