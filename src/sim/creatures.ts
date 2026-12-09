// Wandering monsters that ravage the district they stand in; heroes of the afflicted nation eventually bring them down.
import { identityHash } from "./nation-identity";
import { applyFamineDeaths } from "./food-supply";
import { getWeatherYear } from "./harvest-weather";
import { recordDivineEvent } from "./divine-log";
import { recordSimulationEvent } from "./simulation-settings";
import { drawRulerName } from "./rulers";
import { getNeighborsById, getOwnerByMesoId, getMesoById } from "./world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { WorldState } from "./world-state";

/** One monster loose on the map. */
export interface Monster {
  id: number;
  name: string;
  districtId: MesoRegionId;
  sinceYear: number;
}

/** All monsters of a world. */
export interface CreatureState {
  monsters: Monster[];
  nextId: number;
  /** Last in-world year the monsters acted. */
  lastYear: number;
}

/** Most monsters alive at once. */
export const MAX_MONSTERS = 6;
/** Yearly chance (percent) that a monster appears by itself, and the share of a district's people a raid kills. */
export const NATURAL_MONSTER_PERCENT = 3;
export const MONSTER_RAID_MORTALITY = 0.05;
/** Yearly chance (percent) a monster moves on, and the chance it is slain, which grows with each year it lives. */
export const MONSTER_ROAM_PERCENT = 50;
export const MONSTER_SLAIN_BASE_PERCENT = 15;
export const MONSTER_SLAIN_PER_YEAR_PERCENT = 4;

/**
 * Returns the world's monsters.
 *
 * @param world World to read.
 * @returns The live monsters.
 */
export function getMonsters(world: WorldState): readonly Monster[] {
  return world.creatures?.monsters ?? [];
}

/**
 * Lets a monster appear in a district.
 *
 * @param world World to change.
 * @param districtId Land district where the monster appears.
 * @param announce Records the appearance as a god's intervention when true, otherwise as a natural event.
 * @returns True when a monster appeared.
 */
export function spawnMonster(world: WorldState, districtId: MesoRegionId, announce: boolean): boolean {
  const meso = getMesoById(world).get(districtId);
  const state = world.creatures ??= { monsters: [], nextId: 1, lastYear: getWeatherYear(world) };
  if (!meso || meso.type === "sea" || state.monsters.length >= MAX_MONSTERS) return false;
  const monster: Monster = { id: state.nextId++, name: drawRulerName(world, "monster", state.nextId), districtId, sinceYear: getWeatherYear(world) };
  state.monsters.push(monster);
  const ownerId = getOwnerByMesoId(world).get(districtId);
  const event = { category: "politics" as const, nationIds: ownerId ? [ownerId] : [],
    message: `Monster appears in ${ownerId ?? "the wilds"}: ${monster.name} stirs in a district.` };
  if (announce) recordDivineEvent(world, event);
  else recordSimulationEvent(world, event);
  return true;
}

/**
 * Once a year, lets each monster raid its district, roam on or be slain, and sometimes lets a new one appear.
 *
 * @param world World to update.
 */
export function updateCreatures(world: WorldState): void {
  if (world.settings?.harvestWeatherEnabled !== true) return;
  const year = getWeatherYear(world);
  const state = world.creatures ??= { monsters: [], nextId: 1, lastYear: year };
  if (state.lastYear === year) return;
  state.lastYear = year;
  const seed = world.worldSeed ?? 0;
  if (identityHash(`${seed}:monster-spawn:${year}`) % 100 < NATURAL_MONSTER_PERCENT) {
    const lands = [...getOwnerByMesoId(world).keys()].sort();
    if (lands.length) spawnMonster(world, lands[identityHash(`${seed}:monster-where:${year}`) % lands.length]!, false);
  }
  const survivors: Monster[] = [];
  for (const monster of state.monsters) {
    const ownerId = getOwnerByMesoId(world).get(monster.districtId);
    if (ownerId) {
      applyFamineDeaths(world, [monster.districtId], MONSTER_RAID_MORTALITY);
      world.populationRevision = (world.populationRevision ?? 0) + 1;
      const age = year - monster.sinceYear;
      if (identityHash(`${seed}:monster-slain:${monster.id}:${year}`) % 100 < MONSTER_SLAIN_BASE_PERCENT + MONSTER_SLAIN_PER_YEAR_PERCENT * age) {
        recordSimulationEvent(world, { category: "politics", nationIds: [ownerId],
          message: `Monster slain in ${ownerId}: heroes bring down ${monster.name} after ${age} years.` });
        continue;
      }
      recordSimulationEvent(world, { category: "politics", nationIds: [ownerId],
        message: `Monster raid in ${ownerId}: ${monster.name} ravages a district, killing ${Math.round(MONSTER_RAID_MORTALITY * 100)}% of its people.` });
    }
    if (identityHash(`${seed}:monster-roam:${monster.id}:${year}`) % 100 < MONSTER_ROAM_PERCENT) {
      const options = (getNeighborsById(world).get(monster.districtId) ?? []).filter((id) => getMesoById(world).get(id)?.type !== "sea").sort();
      if (options.length) monster.districtId = options[identityHash(`${seed}:monster-step:${monster.id}:${year}`) % options.length]!;
    }
    survivors.push(monster);
  }
  state.monsters = survivors;
}
