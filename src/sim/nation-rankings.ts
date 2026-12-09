// Computes the leaderboards (technology, land, people, arms, wealth, wonders, dynasties, faiths) shown in the rankings tab.
import { getNationalMilitaryStrength } from "./diplomatic-crises";
import { getWeatherYear } from "./harvest-weather";
import { getNationName } from "./nation-identity";
import { isNationActive } from "./nation-active";
import { countReligionDistricts, getReligionState } from "./religions";
import { getOwnerByMesoId } from "./world-cache";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Every leaderboard the rankings tab can show. */
export const RANKING_CATEGORIES = ["technology", "territory", "population", "military", "treasury", "wonders", "dynasty", "religion"] as const;

/** Key of one leaderboard. */
export type RankingCategory = (typeof RANKING_CATEGORIES)[number];

/** One row of a leaderboard. */
export interface RankingEntry {
  /** Nation the row belongs to; absent for religions. */
  nationId?: NationId;
  /** Display name of the nation or religion. */
  name: string;
  /** Raw score the row is sorted by. */
  value: number;
}

/** A leaderboard with its best rows. */
export interface Ranking {
  category: RankingCategory;
  entries: RankingEntry[];
}

/**
 * Sums the research levels of a nation across every branch.
 *
 * @param world World to read.
 * @param nationId Nation to inspect.
 * @returns The total research level, 0 when the nation has no research record.
 */
function getTechnologyScore(world: WorldState, nationId: NationId): number {
  const levels = world.research?.byNationId.get(nationId)?.levels;
  return levels ? Object.values(levels).reduce((sum, level) => sum + level, 0) : 0;
}

/**
 * Sorts rows from the highest value down and keeps the best ones; ties keep input order.
 *
 * @param entries Candidate rows.
 * @param limit Maximum number of rows.
 * @returns The best rows with a positive value.
 */
function pickTop(entries: RankingEntry[], limit: number): RankingEntry[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => entry.value > 0)
    .sort((a, b) => b.entry.value - a.entry.value || a.index - b.index)
    .slice(0, limit)
    .map(({ entry }) => entry);
}

/**
 * Builds every leaderboard of the world.
 *
 * @param world World to read.
 * @param limit Maximum number of rows per leaderboard.
 * @returns One ranking per category, in RANKING_CATEGORIES order; categories nobody scores in have no rows.
 */
export function getNationRankings(world: WorldState, limit: number): Ranking[] {
  const active = world.nations.filter(isNationActive);
  const year = getWeatherYear(world);
  const population = new Map<NationId, number>();
  for (const [districtId, owner] of getOwnerByMesoId(world)) {
    population.set(owner, (population.get(owner) ?? 0) + (world.regionalPopulations?.get(districtId)?.size ?? 0));
  }
  const rows = (score: (nationId: NationId, index: number) => number): RankingEntry[] =>
    active.map((nation, index) => ({ nationId: nation.id, name: getNationName(world, nation.id, "short"), value: score(nation.id, index) }));
  const byId = new Map(active.map((nation) => [nation.id, nation]));
  const religionState = getReligionState(world);
  const faiths: RankingEntry[] = [...countReligionDistricts(religionState)]
    .map(([id, districts]) => ({ name: religionState.byId.get(id)?.name ?? id, value: districts }));
  const entries: Record<RankingCategory, RankingEntry[]> = {
    technology: rows((id) => getTechnologyScore(world, id)),
    territory: rows((id) => byId.get(id)!.macroRegionIds.length),
    population: rows((id) => Math.round(population.get(id) ?? 0)),
    military: rows((id) => Math.round(getNationalMilitaryStrength(world, id))),
    treasury: rows((id) => Math.round(byId.get(id)!.treasury?.balance ?? 0)),
    wonders: rows((id) => byId.get(id)!.wonders?.length ?? 0),
    dynasty: rows((id) => { const dynasty = byId.get(id)!.dynasty; return dynasty ? Math.max(0, year - dynasty.sinceYear) : 0; }),
    religion: faiths,
  };
  return RANKING_CATEGORIES.map((category) => ({ category, entries: pickTop(entries[category], limit) }));
}
