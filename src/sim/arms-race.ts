// Neighbours in rising tension pour resources into their armies: each arms race strains both treasuries' stability and feeds the tension that caused it.
import { getRelation, isDiplomaticallyProtected } from "./diplomacy";
import { getWeatherYear } from "./harvest-weather";
import { getNationName } from "./nation-identity";
import { isNationActive } from "./nation-active";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getAdjacentNationPairs } from "./world-cache";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** One running arms race between two neighbours. */
export interface ArmsRace {
  /** Pair key, the two nation ids joined by "|" in sorted order. */
  key: string;
  nationAId: NationId;
  nationBId: NationId;
  /** Years the race has run and the current intensity, 1 up to MAX_ARMS_LEVEL. */
  years: number;
  level: number;
}

/** Tension at or above which a race starts, and below which it ends. */
export const ARMS_RACE_START_TENSION = 70;

/** Most races that may run at once; the tensest pairs win the slots. */
export const MAX_ARMS_RACES = 4;
export const ARMS_RACE_END_TENSION = 25;

/** Highest intensity, and the tension added to the pair each year per intensity step. */
export const MAX_ARMS_LEVEL = 5;
export const ARMS_TENSION_PER_LEVEL = 0.6;

/** Years after which exhausted treasuries force a race to end. */
export const ARMS_RACE_MAX_YEARS = 12;

/** Unrest per slow tick a racing nation suffers per intensity step. */
export const ARMS_UNREST_PER_LEVEL = 0.25;

function pairKey(a: NationId, b: NationId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * Returns the unrest per slow tick a nation suffers from the arms races it runs.
 *
 * @param world World to read.
 * @param nationId Nation to look up.
 * @returns Zero when the nation races nobody.
 */
export function getArmsRaceUnrest(world: WorldState, nationId: NationId): number {
  let level = 0;
  for (const race of world.armsRaces?.list ?? []) {
    if (race.nationAId === nationId || race.nationBId === nationId) level += race.level;
  }
  return level * ARMS_UNREST_PER_LEVEL;
}

function isRaceOver(world: WorldState, race: ArmsRace): boolean {
  const a = world.nations.find((nation) => nation.id === race.nationAId);
  const b = world.nations.find((nation) => nation.id === race.nationBId);
  if (!a || !b || !isNationActive(a) || !isNationActive(b)) return true;
  if (race.years >= ARMS_RACE_MAX_YEARS || isDiplomaticallyProtected(world, a.id, b.id)) return true;
  return getRelation(world, a.id, b.id).tension < ARMS_RACE_END_TENSION;
}

/**
 * Once a year escalates running arms races, ends cooled ones and starts races between tense neighbours.
 *
 * @param world World to update.
 */
export function updateArmsRaces(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  const state = world.armsRaces ??= { list: [], lastYear: year - 1 };
  if (state.lastYear === year) return;
  state.lastYear = year;
  for (const race of [...state.list]) {
    if (isRaceOver(world, race)) {
      state.list.splice(state.list.indexOf(race), 1);
      recordSimulationEvent(world, { category: "diplomacy", nationIds: [race.nationAId, race.nationBId],
        message: `Arms race ended: ${getNationName(world, race.nationAId)} and ${getNationName(world, race.nationBId)} stand down after ${race.years} years.` });
      continue;
    }
    race.years += 1;
    race.level = Math.min(MAX_ARMS_LEVEL, race.level + 1);
    getRelation(world, race.nationAId, race.nationBId).tension += race.level * ARMS_TENSION_PER_LEVEL;
  }
  const candidates: Array<{ a: NationId; b: NationId; tension: number }> = [];
  for (const [a, b] of getAdjacentNationPairs(world)) {
    if (state.list.some((race) => race.key === pairKey(a, b))) continue;
    const first = world.nations.find((nation) => nation.id === a), second = world.nations.find((nation) => nation.id === b);
    if (!first || !second || !isNationActive(first) || !isNationActive(second) || isDiplomaticallyProtected(world, a, b)) continue;
    const tension = getRelation(world, a, b).tension;
    if (tension >= ARMS_RACE_START_TENSION) candidates.push({ a, b, tension });
  }
  candidates.sort((x, y) => y.tension - x.tension || (pairKey(x.a, x.b) < pairKey(y.a, y.b) ? -1 : 1));
  for (const { a, b } of candidates) {
    if (state.list.length >= MAX_ARMS_RACES) break;
    state.list.push({ key: pairKey(a, b), nationAId: a, nationBId: b, years: 0, level: 1 });
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [a, b],
      message: `Arms race begins: ${getNationName(world, a)} and ${getNationName(world, b)} arm against each other.` });
  }
}
