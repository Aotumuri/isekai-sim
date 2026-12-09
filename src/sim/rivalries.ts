// Eternal rivalries: two nations that keep going to war come to define themselves against each other, keeping tension high until a long peace or an alliance ends the feud.
import { getRelation, hasTreaty } from "./diplomacy";
import { getWeatherYear } from "./harvest-weather";
import { getNationName } from "./nation-identity";
import { isNationActive } from "./nation-active";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** A standing feud between two nations. */
export interface Rivalry {
  /** Pair key, the two nation ids joined by "|" in sorted order. */
  key: string;
  nationAId: NationId;
  nationBId: NationId;
  /** In-world year of the pair's latest war. */
  lastWarYear: number;
}

/** Rivalry bookkeeping stored on the world. */
export interface RivalryState {
  list: Rivalry[];
  /** In-world years in which each pair's wars began. */
  warYears: Map<string, number[]>;
  /** Wars already counted, so a long war counts once. */
  seenWarIds: Set<string>;
  lastYear: number;
}

/** Wars within the window that make a rivalry, and the window length in years. */
export const RIVALRY_WARS = 2;
export const RIVALRY_WINDOW_YEARS = 40;

/** Grievance and tension that turn even a single war into a feud. */
export const RIVALRY_GRIEVANCE = 35;
export const RIVALRY_TENSION = 50;

/** Most simultaneous rivalries in the world, and the most one nation may be part of. */
export const MAX_RIVALRIES = 3;
export const MAX_RIVALRIES_PER_NATION = 1;

/** Years of peace after which a feud fades. */
export const RIVALRY_FADE_YEARS = 25;

/** Tension a rivalry adds each year, and the tension it never pushes past. */
export const RIVALRY_TENSION_PER_YEAR = 2;
export const RIVALRY_TENSION_CAP = 85;

function pairKey(a: NationId, b: NationId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * Counts new wars every slow tick; once a year ends faded feuds, feeds living ones and declares new rivalries.
 *
 * @param world World to update.
 */
export function updateRivalries(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  const state: RivalryState = world.rivalries ??= { list: [], warYears: new Map(), seenWarIds: new Set(), lastYear: year - 1 };
  for (const war of world.wars) {
    if (state.seenWarIds.has(war.id)) continue;
    state.seenWarIds.add(war.id);
    const key = pairKey(war.nationAId, war.nationBId);
    const years = state.warYears.get(key) ?? [];
    years.push(year);
    state.warYears.set(key, years.filter((item) => year - item <= RIVALRY_WINDOW_YEARS));
    const rivalry = state.list.find((item) => item.key === key);
    if (rivalry) rivalry.lastWarYear = year;
  }
  if (state.lastYear === year) return;
  state.lastYear = year;
  for (const rivalry of [...state.list]) {
    const a = world.nations.find((nation) => nation.id === rivalry.nationAId), b = world.nations.find((nation) => nation.id === rivalry.nationBId);
    const gone = !a || !b || !isNationActive(a) || !isNationActive(b);
    if (gone || year - rivalry.lastWarYear >= RIVALRY_FADE_YEARS || hasTreaty(world, rivalry.nationAId, rivalry.nationBId, "alliance")) {
      state.list.splice(state.list.indexOf(rivalry), 1);
      // A feud that faded starts counting wars afresh.
      state.warYears.delete(rivalry.key);
      if (!gone) recordSimulationEvent(world, { category: "diplomacy", nationIds: [rivalry.nationAId, rivalry.nationBId],
        message: `Rivalry fades: ${getNationName(world, rivalry.nationAId)} and ${getNationName(world, rivalry.nationBId)} let their old feud rest.` });
      continue;
    }
    const relation = getRelation(world, rivalry.nationAId, rivalry.nationBId);
    relation.tension = Math.max(relation.tension, Math.min(RIVALRY_TENSION_CAP, relation.tension + RIVALRY_TENSION_PER_YEAR));
  }
  for (const [key, years] of [...state.warYears].sort(([x], [y]) => (x < y ? -1 : 1))) {
    if (state.list.length >= MAX_RIVALRIES) break;
    if (state.list.some((item) => item.key === key)) continue;
    const [nationAId, nationBId] = key.split("|") as [NationId, NationId];
    const busy = (id: NationId) => state.list.filter((item) => item.nationAId === id || item.nationBId === id).length >= MAX_RIVALRIES_PER_NATION;
    if (busy(nationAId) || busy(nationBId)) continue;
    const recent = years.filter((item) => year - item <= RIVALRY_WINDOW_YEARS).length;
    const relation = getRelation(world, nationAId, nationBId, true);
    // Two wars make a feud; so does one war that left deep grievance and tension.
    if (recent < RIVALRY_WARS && !(recent >= 1 && relation.grievance >= RIVALRY_GRIEVANCE && relation.tension >= RIVALRY_TENSION)) continue;
    const a = world.nations.find((nation) => nation.id === nationAId), b = world.nations.find((nation) => nation.id === nationBId);
    if (!a || !b || !isNationActive(a) || !isNationActive(b)) continue;
    state.list.push({ key, nationAId, nationBId, lastWarYear: Math.max(...years) });
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [nationAId, nationBId],
      message: `Eternal rivalry: ${getNationName(world, nationAId)} and ${getNationName(world, nationBId)}, after ${recent === 1 ? "a bitter war" : `${recent} wars`}, become sworn rivals.` });
  }
}
