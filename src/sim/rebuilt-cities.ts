// Rebuilt cities: a nation that holds the ashes of a razed city for years eventually raises it again.
import { createPlaceName } from "./commerce-state";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "./world-state";

/** A city that was burned down. */
export interface RazedCity {
  districtId: MesoRegionId;
  /** In-world year of the burning. */
  year: number;
}

/** Years the ashes lie before rebuilding starts, and years after which the memory fades. */
export const REBUILD_DELAY_YEARS = 8;
export const REBUILD_MEMORY_YEARS = 60;

/** Treasury needed, cash spent, and yearly chance (percent) of rebuilding. */
export const REBUILD_MIN_BALANCE = 100;
export const REBUILD_COST = 50;
export const REBUILD_PERCENT = 25;

/**
 * Remembers a razed city so it can be rebuilt later.
 *
 * @param world World to update.
 * @param districtId District whose city burned.
 */
export function recordRazedCity(world: WorldState, districtId: MesoRegionId): void {
  const list = world.razedCities ??= [];
  if (!list.some((item) => item.districtId === districtId)) list.push({ districtId, year: getWeatherYear(world) });
}

/**
 * Once a year lets owners rebuild razed cities they hold in peace.
 *
 * @param world World to update.
 */
export function updateRebuiltCities(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0 || !world.razedCities?.length) return;
  const year = getWeatherYear(world);
  if (world.rebuildYear === year) return;
  world.rebuildYear = year;
  const regions = getMesoById(world), owners = getOwnerByMesoId(world), seed = world.worldSeed ?? 0;
  const keep: RazedCity[] = [];
  for (const item of world.razedCities) {
    const region = regions.get(item.districtId);
    const age = year - item.year;
    if (!region || region.building !== null || age > REBUILD_MEMORY_YEARS) continue;
    const owner = world.nations.find((nation) => nation.id === owners.get(item.districtId));
    const ready = age >= REBUILD_DELAY_YEARS && owner && isNationActive(owner) && owner.treasury && owner.treasury.balance >= REBUILD_MIN_BALANCE &&
      !world.occupation.mesoById.has(item.districtId) && !world.wars.some((war) => war.nationAId === owner.id || war.nationBId === owner.id) &&
      identityHash(`${seed}:rebuild:${item.districtId}:${year}`) % 100 < REBUILD_PERCENT;
    if (!ready) { keep.push(item); continue; }
    owner.treasury!.balance -= REBUILD_COST;
    region.building = "city";
    world.buildingVersion += 1;
    world.rebuildCount = (world.rebuildCount ?? 0) + 1;
    recordEventMark(world, { kind: "freecity", fromId: item.districtId });
    recordSimulationEvent(world, { category: "politics", nationIds: [owner.id],
      message: `Rebuilt city: ${getNationName(world, owner.id)} raises ${createPlaceName(world, item.districtId)} again from its ashes.` });
  }
  world.razedCities = keep;
}
