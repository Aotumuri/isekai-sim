// Starving nations raid the granaries of well-fed neighbours, souring relations and sometimes ending in war.
import { getRelation, isDiplomaticallyProtected } from "./diplomacy";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { recordEventMark } from "./outbreaks";
import { getAdjacentNationPairs } from "./world-cache";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Ration coverage below which a nation is starving, and at or above which a neighbour counts as well fed. */
export const HUNGER_COVERAGE = 0.7;
export const FED_COVERAGE = 1;

/** Tension and grievance a raid adds between the pair, and the share of unrest it relieves at home. */
export const RAID_TENSION = 6;
export const RAID_GRIEVANCE = 5;

/** Slow ticks a starving nation waits between raids on the same neighbour (three years). */
export const RAID_COOLDOWN = 108;

function getCoverage(world: WorldState, id: NationId): number | undefined {
  const nation = world.nations.find((item) => item.id === id);
  return nation && isNationActive(nation) ? nation.food?.rationCoverage : undefined;
}

/**
 * Once a year lets each starving nation raid its best-fed unprotected neighbour.
 *
 * @param world World to update.
 */
export function updateHungerRaids(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.settings?.foodEnabled === false || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  const state = world.hungerRaids ??= { lastYear: year - 1, lastRaid: new Map() };
  if (state.lastYear === year) return;
  state.lastYear = year;
  const best = new Map<NationId, { id: NationId; coverage: number }>();
  for (const [a, b] of getAdjacentNationPairs(world)) {
    for (const [hungry, fed] of [[a, b], [b, a]] as const) {
      const hungryCoverage = getCoverage(world, hungry), fedCoverage = getCoverage(world, fed);
      if (hungryCoverage === undefined || fedCoverage === undefined || hungryCoverage >= HUNGER_COVERAGE || fedCoverage < FED_COVERAGE) continue;
      if (isDiplomaticallyProtected(world, hungry, fed)) continue;
      const current = best.get(hungry);
      if (!current || fedCoverage > current.coverage || (fedCoverage === current.coverage && fed < current.id)) best.set(hungry, { id: fed, coverage: fedCoverage });
    }
  }
  for (const [hungry, { id: fed }] of [...best].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const key = `${hungry}>${fed}`;
    if (world.time.slowTick - (state.lastRaid.get(key) ?? -RAID_COOLDOWN) < RAID_COOLDOWN) continue;
    state.lastRaid.set(key, world.time.slowTick);
    const relation = getRelation(world, hungry, fed);
    relation.tension = Math.min(100, relation.tension + RAID_TENSION);
    relation.grievance = Math.min(100, relation.grievance + RAID_GRIEVANCE);
    const hungryCapital = world.nations.find((nation) => nation.id === hungry)?.capitalMesoId, fedCapital = world.nations.find((nation) => nation.id === fed)?.capitalMesoId;
    if (hungryCapital && fedCapital) recordEventMark(world, { kind: "raid", fromId: hungryCapital, toId: fedCapital });
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [hungry, fed],
      message: `Hunger raids: starving ${getNationName(world, hungry)} plunders the granaries of ${getNationName(world, fed)}.` });
  }
}
