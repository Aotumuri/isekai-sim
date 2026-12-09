// Lets bordering nations of one dominant ancestry that like and trust each other unite peacefully into a single state.
import type { NationId } from "../worldgen/nation";
import { getRelation } from "./diplomacy";
import { leaveFaction, getNationFaction } from "./factions";
import { isNationActive } from "./nation-active";
import { getNationCharacter } from "./nation-character";
import { identityHash } from "./nation-identity";
import { dominantGroup, POPULATION_GROUPS } from "./regional-population";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { inheritIntegratedGovernment } from "./state-succession";
import { getSubjectOverlord } from "./subject-governments";
import { transferTerritories } from "./territory-transfer";
import { getAdjacentNationPairs, getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Slow ticks between reviews (one in-world year) and the offset within the year. */
export const UNIFICATION_REVIEW_INTERVAL = 36;
export const UNIFICATION_REVIEW_OFFSET = 30;
/** Slow ticks before the first unification can happen (twenty years). */
export const UNIFICATION_MIN_TICK = 720;
/** Opinion and trust both nations need of each other. */
export const NATIONAL_UNIFICATION_OPINION = 55;
export const NATIONAL_UNIFICATION_TRUST = 50;
/** Share of a nation's people that must belong to the shared ancestry. */
export const SHARED_ANCESTRY_SHARE = 0.5;
/** Yearly chance (percent) that an eligible pair unites, and the cooperation both rulers need. */
export const NATIONAL_UNIFICATION_PERCENT = 6;
export const NATIONAL_UNIFICATION_COOPERATION = 0.5;

/**
 * Finds the ancestry group that most of a nation's people belong to.
 *
 * @param world World that holds the regional populations.
 * @param nationId Nation to measure.
 * @returns The dominant ancestry group and its share of the people, or undefined for a nation without population data.
 */
export function getDominantAncestry(world: WorldState, nationId: NationId): { group: number; share: number } | undefined {
  const populations = world.regionalPopulations;
  if (!populations) return undefined;
  const totals = POPULATION_GROUPS.ancestry.map(() => 0);
  let size = 0;
  for (const [id, owner] of getOwnerByMesoId(world)) {
    const population = populations.get(id);
    if (owner !== nationId || !population?.size) continue;
    size += population.size;
    population.ancestry.forEach((count, group) => { totals[group]! += count; });
  }
  return size ? { group: dominantGroup(totals), share: Math.max(...totals) / size } : undefined;
}

/**
 * Tells whether two bordering nations may unite.
 *
 * @param world World to read.
 * @param a First nation id.
 * @param b Second nation id.
 * @returns True when both are free, at peace, of one ancestry, cooperative and fond of each other.
 */
function mayUnite(world: WorldState, a: NationId, b: NationId): boolean {
  const first = world.nations.find((nation) => nation.id === a), second = world.nations.find((nation) => nation.id === b);
  if (!first || !second || !isNationActive(first) || !isNationActive(second) || getSubjectOverlord(world, a) || getSubjectOverlord(world, b)) return false;
  if (world.wars.some((war) => [war.nationAId, war.nationBId].some((id) => id === a || id === b))) return false;
  const relation = getRelation(world, a, b);
  if (relation.opinion < NATIONAL_UNIFICATION_OPINION || relation.trust < NATIONAL_UNIFICATION_TRUST) return false;
  if (getNationCharacter(world, a).cooperation < NATIONAL_UNIFICATION_COOPERATION || getNationCharacter(world, b).cooperation < NATIONAL_UNIFICATION_COOPERATION) return false;
  const left = getDominantAncestry(world, a), right = getDominantAncestry(world, b);
  return !!left && !!right && left.group === right.group && left.share >= SHARED_ANCESTRY_SHARE && right.share >= SHARED_ANCESTRY_SHARE;
}

/**
 * Reviews unification once a year: at most one eligible pair of bordering nations merges into the larger one.
 *
 * @param world World to update.
 */
export function updateNationalUnification(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick < UNIFICATION_MIN_TICK ||
    world.time.slowTick % UNIFICATION_REVIEW_INTERVAL !== UNIFICATION_REVIEW_OFFSET) return;
  const pairs = getAdjacentNationPairs(world).filter(([a, b]) => mayUnite(world, a, b))
    .sort(([a1, b1], [a2, b2]) => `${a1}|${b1}`.localeCompare(`${a2}|${b2}`));
  for (const [a, b] of pairs) {
    if (identityHash(`${world.worldSeed ?? 0}:${a}:${b}:unite:${world.time.slowTick}`) % 100 >= NATIONAL_UNIFICATION_PERCENT) continue;
    const first = world.nations.find((nation) => nation.id === a)!, second = world.nations.find((nation) => nation.id === b)!;
    const [leader, absorbed] = first.macroRegionIds.length >= second.macroRegionIds.length ? [first, second] : [second, first];
    const districts = world.macroRegions.filter(({ nationId }) => nationId === absorbed.id).flatMap(({ mesoRegionIds }) => mesoRegionIds);
    if (!transferTerritories(world, [{ from: absorbed.id, to: leader.id, regionIds: districts }], "unification")) continue;
    if (absorbed.treasury && leader.treasury) { leader.treasury.balance += absorbed.treasury.balance; absorbed.treasury.balance = 0; }
    inheritIntegratedGovernment(world, absorbed, leader);
    if (getNationFaction(world, absorbed.id)) leaveFaction(world, absorbed.id, "unification");
    recordSimulationEvent(world, { category: "politics", nationIds: [leader.id, absorbed.id],
      message: `National unification: ${leader.id} and ${absorbed.id} unite as one people.` });
    return;
  }
}
