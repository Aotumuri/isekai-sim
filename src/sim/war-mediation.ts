// Lets a trusted, peaceable third nation mediate a long war, wearing down both sides' will to fight.
import { getRelation } from "./diplomacy";
import { warFatigueKey } from "./diplomatic-peace";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationCharacter } from "./nation-character";
import { identityHash } from "./nation-identity";
import { getWarDeclarationMode, recordSimulationEvent } from "./simulation-settings";
import { getSubjectOverlord } from "./subject-governments";
import { fastTicksToDays } from "./time";
import { buildWarAdjacency, isAtWar } from "./war-state";
import type { WorldState } from "./world-state";

/** Days a war must have lasted before anyone offers to mediate. */
export const MEDIATION_MIN_WAR_DAYS = 730;

/** Share of eligible wars (percent) mediated in a review. */
export const MEDIATION_PERCENT = 30;

/** Fatigue added to both sides by a mediation. */
export const MEDIATION_FATIGUE = 15;

/** Cooperation and trust a mediator needs. */
export const MEDIATOR_COOPERATION = 0.6;
export const MEDIATOR_TRUST = 45;

/**
 * Once a year, lets a peaceable neutral nation that both belligerents trust mediate each long war.
 *
 * @param world World to update.
 */
export function updateWarMediation(world: WorldState): void {
  if (getWarDeclarationMode(world) !== "diplomacy" || !world.wars.length || world.time.slowTick === 0 || world.time.slowTick % 36 !== 0) return;
  const year = getWeatherYear(world);
  if (world.lastMediationYear === year) return;
  world.lastMediationYear = year;
  const wars = buildWarAdjacency(world.wars);
  for (const war of world.wars) {
    if (war.isTest || fastTicksToDays(world.time.fastTick - war.startedAtFastTick) < MEDIATION_MIN_WAR_DAYS) continue;
    if (identityHash(`${world.worldSeed ?? 0}:${warFatigueKey(war)}:mediate:${year}`) % 100 >= MEDIATION_PERCENT) continue;
    const mediator = world.nations.filter((nation) => isNationActive(nation) && !getSubjectOverlord(world, nation.id) &&
      nation.id !== war.nationAId && nation.id !== war.nationBId && !isAtWar(nation.id, war.nationAId, wars) && !isAtWar(nation.id, war.nationBId, wars) &&
      getNationCharacter(world, nation.id).cooperation >= MEDIATOR_COOPERATION &&
      getRelation(world, nation.id, war.nationAId).trust >= MEDIATOR_TRUST && getRelation(world, nation.id, war.nationBId).trust >= MEDIATOR_TRUST)
      .sort((a, b) => b.macroRegionIds.length - a.macroRegionIds.length || a.id.localeCompare(b.id))[0];
    if (!mediator) continue;
    const sides = war.exhaustionByNationId ??= new Map();
    for (const id of [war.nationAId, war.nationBId]) {
      const side = sides.get(id) ?? { fatigue: 0, countedCasualties: 0 };
      sides.set(id, { ...side, fatigue: Math.min(100, side.fatigue + MEDIATION_FATIGUE) });
      const relation = getRelation(world, mediator.id, id);
      relation.opinion = Math.min(100, relation.opinion + 3);
    }
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [mediator.id, war.nationAId, war.nationBId],
      message: `Mediation: ${mediator.id} brokers talks between ${war.nationAId} and ${war.nationBId}, and both grow weary of war.` });
  }
}
