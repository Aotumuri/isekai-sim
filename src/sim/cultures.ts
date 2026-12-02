// Lets the cultures of prestigious nations spread across borders and announces the leading culture and cultural spheres.
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import { getFamePrestige } from "./great-people";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { dominantGroup, getRegionalPopulations, POPULATION_GROUPS } from "./regional-population";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Observed cultural geography of the world. */
export interface CultureState {
  lastYear: number;
  /** Culture holding the most districts at the last review. */
  leader?: number;
  /** Most nations each culture has shaped so far. */
  peakNations: number[];
  /** Dominant culture of each nation at the last review. */
  nationCulture: Map<NationId, number>;
  /** Bumped whenever a review changed any district's culture. */
  version: number;
}

/** Share of a culture's pull a prestige gap of 100% moves each year. */
export const CULTURE_PULL = 0.012;

/** Share of the minority cultures a district gives up each year to its capital's culture. */
export const CAPITAL_PULL = 0.006;

/** Nation counts at which a culture sphere is announced. */
export const SPHERE_MILESTONES = [3, 5, 8, 12] as const;

/**
 * Returns the cultural state, creating it when absent.
 *
 * @param world World to read.
 * @returns The mutable state.
 */
export function getCultureState(world: WorldState): CultureState {
  return world.cultures ??= { lastYear: -1, peakNations: POPULATION_GROUPS.culture.map(() => 0), nationCulture: new Map(), version: 0 };
}

/**
 * Measures how strongly a nation's culture radiates: land, wonders, research and the fame of its great people.
 *
 * @param world World to read.
 * @param nationId Nation to measure.
 * @param districts Districts the nation owns.
 * @returns The prestige score.
 */
export function getNationPrestige(world: WorldState, nationId: NationId, districts: number): number {
  const nation = world.nations.find((candidate) => candidate.id === nationId);
  const research = Object.values(world.research?.byNationId.get(nationId)?.levels ?? {}).reduce((sum, level) => sum + level, 0);
  return districts * 0.5 + (nation?.wonders?.length ?? 0) * 3 + research * 0.5 + getFamePrestige(world, nationId);
}

/**
 * Counts the districts whose majority follows each culture.
 *
 * @param world World to read.
 * @returns District counts indexed by culture group.
 */
export function countCultureDistricts(world: WorldState): number[] {
  const counts = POPULATION_GROUPS.culture.map(() => 0);
  for (const population of getRegionalPopulations(world).values()) counts[dominantGroup(population.culture)]! += 1;
  return counts;
}

function pullTowards(culture: number[], target: number, share: number): void {
  let moved = 0;
  for (let group = 0; group < culture.length; group++) {
    if (group === target) continue;
    const amount = culture[group]! * share;
    culture[group]! -= amount;
    moved += amount;
  }
  culture[target]! += moved;
}

function diffuseCultures(world: WorldState, state: CultureState, prestige: Map<NationId, number>): void {
  const owners = getOwnerByMesoId(world), populations = getRegionalPopulations(world);
  const mesoById = new Map(world.mesoRegions.map((region) => [region.id, region]));
  const pulls = new Map<MesoRegionId, Map<number, number>>();
  const add = (id: MesoRegionId, target: number, share: number) => {
    const entry = pulls.get(id) ?? new Map<number, number>();
    entry.set(target, (entry.get(target) ?? 0) + share);
    pulls.set(id, entry);
  };
  for (const [id, owner] of owners) {
    const population = populations.get(id), meso = mesoById.get(id);
    if (!population || !meso) continue;
    const mine = dominantGroup(population.culture);
    for (const neighbor of meso.neighbors) {
      const other = owners.get(neighbor.id), theirs = populations.get(neighbor.id);
      if (!other || other === owner || !theirs) continue;
      const gap = (prestige.get(other) ?? 0) - (prestige.get(owner) ?? 0);
      const target = dominantGroup(theirs.culture);
      if (gap > 0 && target !== mine) add(id, target, CULTURE_PULL * gap / ((prestige.get(other) ?? 0) + (prestige.get(owner) ?? 0) + 1));
    }
    const capital = world.nations.find((nation) => nation.id === owner)?.capitalMesoId;
    const home = capital ? populations.get(capital) : undefined;
    if (home && capital !== id && dominantGroup(home.culture) !== mine) add(id, dominantGroup(home.culture), CAPITAL_PULL);
  }
  for (const [id, targets] of pulls) {
    for (const [target, share] of targets) pullTowards(populations.get(id)!.culture, target, Math.min(0.04, share));
  }
  if (pulls.size) {
    state.version += 1;
    world.populationRevision = (world.populationRevision ?? 0) + 1;
  }
}

function observeCultures(world: WorldState, state: CultureState, firstReview: boolean): void {
  const owners = getOwnerByMesoId(world), populations = getRegionalPopulations(world);
  const districts = countCultureDistricts(world);
  const total = districts.reduce((sum, count) => sum + count, 0);
  const leader = districts.reduce((best, count, index) => count > districts[best]! ? index : best, 0);
  if (state.leader !== undefined && leader !== state.leader && districts[leader]! > districts[state.leader]! && !firstReview) {
    recordSimulationEvent(world, { category: "politics", nationIds: [],
      message: `Culture leads: ${POPULATION_GROUPS.culture[leader]} now holds the most districts, ${districts[leader]} of ${total}.` });
  }
  state.leader = leader;
  const weights = new Map<NationId, number[]>();
  for (const [id, owner] of owners) {
    const population = populations.get(id);
    if (!population) continue;
    const entry = weights.get(owner) ?? POPULATION_GROUPS.culture.map(() => 0);
    population.culture.forEach((count, group) => { entry[group]! += count; });
    weights.set(owner, entry);
  }
  const nations = new Map<NationId, number>();
  for (const [nationId, entry] of [...weights].sort((a, b) => a[0].localeCompare(b[0]))) {
    const nation = world.nations.find((candidate) => candidate.id === nationId);
    if (nation && isNationActive(nation)) nations.set(nationId, dominantGroup(entry));
  }
  let announced = false;
  for (const [nationId, culture] of nations) {
    const before = state.nationCulture.get(nationId);
    if (before !== undefined && before !== culture && !announced && !firstReview) {
      announced = true;
      recordSimulationEvent(world, { category: "politics", nationIds: [nationId],
        message: `Culture shift in ${nationId}: its people now follow the ${POPULATION_GROUPS.culture[culture]} way of life.` });
    }
  }
  state.nationCulture = nations;
  const sizes = POPULATION_GROUPS.culture.map(() => 0);
  for (const culture of nations.values()) sizes[culture]! += 1;
  sizes.forEach((size, culture) => {
    const reached = SPHERE_MILESTONES.filter((step) => size >= step && step > (state.peakNations[culture] ?? 0)).at(-1);
    if (reached === undefined) return;
    state.peakNations[culture] = size;
    if (!firstReview) recordSimulationEvent(world, { category: "politics", nationIds: [],
      message: `Culture sphere: ${POPULATION_GROUPS.culture[culture]} now shapes ${size} nations.` });
  });
}

/**
 * Lets prestigious cultures spread once per in-world year and announces shifts in the world's cultural map.
 *
 * @param world World to update.
 */
export function updateCultures(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0 || world.time.slowTick % 36 !== 0) return;
  const year = getWeatherYear(world), state = getCultureState(world);
  if (state.lastYear === year) return;
  const firstReview = state.lastYear < 0;
  state.lastYear = year;
  const owners = getOwnerByMesoId(world);
  const sizes = new Map<NationId, number>();
  for (const owner of owners.values()) sizes.set(owner, (sizes.get(owner) ?? 0) + 1);
  const prestige = new Map([...sizes].map(([nationId, count]) => [nationId, getNationPrestige(world, nationId, count)] as const));
  diffuseCultures(world, state, prestige);
  observeCultures(world, state, firstReview);
}
