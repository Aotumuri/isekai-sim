// Gives a disputed throne a rival claimant who shelters abroad and may return with a foreign army.
import { getRelation } from "./diplomacy";
import { startDiplomaticWar } from "./diplomatic-crises";
import { isNationActive } from "./nation-active";
import { getNationCharacter } from "./nation-character";
import { identityHash } from "./nation-identity";
import type { NationRuntime } from "./nation-runtime";
import { crownPretender, drawRulerName } from "./rulers";
import { recordSimulationEvent } from "./simulation-settings";
import { getSubjectOverlord } from "./subject-governments";
import { buildWarAdjacency, findWar, isAtWar } from "./war-state";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** A rival claimant to a nation's throne, sheltered at a foreign court. */
export interface Pretender {
  name: string;
  backerId: NationId;
  sinceYear: number;
  /** Capital falls of the claimed nation when the backer's war began; set once the war is on. */
  fallsAtWarStart?: number;
  /** Macro regions the claimed nation held when the war began. */
  landAtWarStart?: number;
}

/** Highest opinion of the throne nation at which a court still shelters its pretender. */
export const SHELTER_MAX_OPINION = 20;

/** Lowest aggression a backer needs to take up a pretender's cause. */
export const BACKER_MIN_AGGRESSION = 0.35;

/** Years a pretender stays relevant, and the earliest year after which the backer may go to war. */
export const PRETENDER_LIFESPAN_YEARS = 15;
export const PRETENDER_WAR_DELAY_YEARS = 2;

/** Yearly chance (percent) of the backer's war, and the chance when the throne is unstable. */
export const PRETENDER_WAR_PERCENT = 15;
export const PRETENDER_WAR_UNSTABLE_PERCENT = 40;

/** Domestic unrest at which the throne counts as unstable. */
export const UNSTABLE_UNREST = 40;

function findBacker(world: WorldState, nation: NationRuntime): NationRuntime | undefined {
  const wars = buildWarAdjacency(world.wars);
  return world.nations
    .filter((other) => other.id !== nation.id && isNationActive(other) && !getSubjectOverlord(world, other.id) && !isAtWar(other.id, nation.id, wars) &&
      getNationCharacter(world, other.id).aggression >= BACKER_MIN_AGGRESSION &&
      getRelation(world, other.id, nation.id).opinion <= SHELTER_MAX_OPINION)
    .sort((a, b) => getRelation(world, a.id, nation.id).opinion - getRelation(world, b.id, nation.id).opinion || a.id.localeCompare(b.id))[0];
}

/**
 * Lets the losing branch of a disputed succession flee to a rival court as a pretender.
 *
 * @param world World to update.
 * @param nation Nation whose throne is disputed.
 * @param year Current in-world year.
 * @param rulerIndex Ordinal of the new ruler, used to draw a distinct claimant name.
 */
export function raisePretender(world: WorldState, nation: NationRuntime, year: number, rulerIndex: number): void {
  if (nation.pretender) return;
  const backer = findBacker(world, nation);
  if (!backer) return;
  const name = drawRulerName(world, nation.id, rulerIndex + 100);
  nation.pretender = { name, backerId: backer.id, sinceYear: year };
  recordSimulationEvent(world, { category: "politics", nationIds: [nation.id, backer.id],
    message: `Pretender in ${nation.id}: ${name} found shelter at the court of ${backer.id}.` });
}

function dropPretender(world: WorldState, nation: NationRuntime, pretender: Pretender, silent = false): void {
  delete nation.pretender;
  if (!silent) recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
    message: `Pretender faded in ${nation.id}: the claim of ${pretender.name} came to nothing.` });
}

/**
 * Advances a nation's pretender once a year: the backer may march, and a won war puts the claimant on the throne.
 *
 * @param world World to update.
 * @param nation Nation that may have a pretender.
 * @param year Current in-world year.
 */
export function updatePretender(world: WorldState, nation: NationRuntime, year: number): void {
  const pretender = nation.pretender;
  if (!pretender) return;
  const backer = world.nations.find((other) => other.id === pretender.backerId);
  if (!backer || !isNationActive(backer)) { dropPretender(world, nation, pretender); return; }
  if (pretender.fallsAtWarStart !== undefined) {
    if (findWar(world.wars, backer.id, nation.id)) return;
    if (nation.capitalFallCount > pretender.fallsAtWarStart || nation.macroRegionIds.length < (pretender.landAtWarStart ?? 0)) crownPretender(world, nation, pretender.name, backer.id, year);
    else dropPretender(world, nation, pretender);
    delete nation.pretender;
    return;
  }
  const age = year - pretender.sinceYear;
  if (age > PRETENDER_LIFESPAN_YEARS) { dropPretender(world, nation, pretender); return; }
  if (age < PRETENDER_WAR_DELAY_YEARS) return;
  const unrest = world.domesticUnrest?.byNationId.get(nation.id)?.pressure ?? 0;
  const percent = unrest >= UNSTABLE_UNREST || nation.ruler?.regencyUntilYear !== undefined ? PRETENDER_WAR_UNSTABLE_PERCENT : PRETENDER_WAR_PERCENT;
  if (identityHash(`${world.worldSeed ?? 0}:${nation.id}:pretender-war:${year}`) % 100 >= percent) return;
  if (!startDiplomaticWar(world, backer.id, nation.id, "succession")) return;
  pretender.fallsAtWarStart = nation.capitalFallCount;
  pretender.landAtWarStart = nation.macroRegionIds.length;
  recordSimulationEvent(world, { category: "military", nationIds: [backer.id, nation.id],
    message: `Pretender's war: ${backer.id} marches to put ${pretender.name} on the throne of ${nation.id}.` });
}
