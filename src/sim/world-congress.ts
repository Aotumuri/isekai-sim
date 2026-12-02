// Convenes an occasional congress of the great powers whose mood decides between lasting accord and bitter deadlock.
import { getRelation } from "./diplomacy";
import { TREATY_DURATION_SLOW_TICKS } from "./diplomatic-time";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { getWarDeclarationMode, recordSimulationEvent } from "./simulation-settings";
import { getSubjectOverlord } from "./subject-governments";
import { buildWarAdjacency, isAtWar } from "./war-state";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Great powers invited to a congress. */
export const CONGRESS_ATTENDEES = 5;

/** Share of years (percent) in which a congress convenes, and the minimum years between congresses. */
export const CONGRESS_PERCENT = 8;
export const CONGRESS_MIN_GAP_YEARS = 6;

/** Average opinion at or above which a congress ends in concord, and at or below which it deadlocks. */
export const CONCORD_OPINION = 30;
export const DEADLOCK_OPINION = 0;

/** The three ways a congress can end. */
export type CongressOutcome = "concord" | "compromise" | "deadlock";

/**
 * Decides how a congress ends from the average opinion of the attendees.
 *
 * @param averageOpinion Mean opinion between attendee pairs that are not at war.
 * @returns The outcome.
 */
export function judgeCongress(averageOpinion: number): CongressOutcome {
  if (averageOpinion >= CONCORD_OPINION) return "concord";
  return averageOpinion <= DEADLOCK_OPINION ? "deadlock" : "compromise";
}

/**
 * Convenes a congress of the largest independent nations in some years, and applies its outcome to their relations.
 *
 * @param world World to update.
 */
export function updateWorldCongress(world: WorldState): void {
  if (getWarDeclarationMode(world) !== "diplomacy" || world.time.slowTick === 0 || world.time.slowTick % 36 !== 0) return;
  const year = getWeatherYear(world);
  if (world.lastCongressCheckYear === year) return;
  world.lastCongressCheckYear = year;
  if (year - (world.lastCongressYear ?? -CONGRESS_MIN_GAP_YEARS) < CONGRESS_MIN_GAP_YEARS ||
    identityHash(`${world.worldSeed ?? 0}:congress:${year}`) % 100 >= CONGRESS_PERCENT) return;
  const powers = world.nations.filter((nation) => isNationActive(nation) && !getSubjectOverlord(world, nation.id))
    .sort((a, b) => b.macroRegionIds.length - a.macroRegionIds.length).slice(0, CONGRESS_ATTENDEES);
  if (powers.length < 3) return;
  world.lastCongressYear = year;
  const wars = buildWarAdjacency(world.wars);
  const pairs: [NationId, NationId][] = [];
  for (let i = 0; i < powers.length; i++) for (let j = i + 1; j < powers.length; j++) {
    if (!isAtWar(powers[i]!.id, powers[j]!.id, wars)) pairs.push([powers[i]!.id, powers[j]!.id]);
  }
  if (!pairs.length) return;
  const average = pairs.reduce((sum, [a, b]) => sum + getRelation(world, a, b).opinion, 0) / pairs.length;
  const outcome = judgeCongress(average);
  for (const [a, b] of pairs) {
    const relation = getRelation(world, a, b);
    if (outcome === "concord") {
      relation.opinion = Math.min(100, relation.opinion + 8);
      relation.trust = Math.min(100, relation.trust + 5);
      relation.tension = Math.max(0, relation.tension - 15);
      if (!relation.treaties.some((treaty) => treaty.type === "non-aggression" && treaty.expiresAtSlowTick > world.time.slowTick)) {
        relation.treaties.push({ type: "non-aggression", expiresAtSlowTick: world.time.slowTick + TREATY_DURATION_SLOW_TICKS["non-aggression"] });
      }
    } else if (outcome === "compromise") relation.opinion = Math.min(100, relation.opinion + 4);
    else {
      relation.opinion = Math.max(-100, relation.opinion - 6);
      relation.tension = Math.min(100, relation.tension + 10);
    }
  }
  const host = getNationName(world, powers[0]!.id, "short");
  recordSimulationEvent(world, { category: "diplomacy", nationIds: powers.map((nation) => nation.id),
    message: `World congress: the Congress of ${host} ends in ${outcome} among ${powers.length} powers.` });
}
