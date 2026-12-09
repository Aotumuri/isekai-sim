// Lets overwhelming powers draw weak neighbours into a tributary system: yearly tribute for protection, until the tributary outgrows it.
import { getRelation } from "./diplomacy";
import { getNationFaction } from "./factions";
import { getNationalMilitaryStrength } from "./diplomatic-crises";
import { isNationActive } from "./nation-active";
import { identityHash } from "./nation-identity";
import { getWarDeclarationMode, recordSimulationEvent } from "./simulation-settings";
import { getSubjectOverlord } from "./subject-governments";
import { findWar } from "./war-state";
import { getAdjacentNationPairs } from "./world-cache";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** A tributary relationship: the tributary pays, the overlord protects. */
export interface Tribute {
  overlordId: NationId;
  tributaryId: NationId;
  sinceSlowTick: number;
}

/** Slow ticks between tribute reviews (one in-world year) and the offset within the year. */
export const TRIBUTE_REVIEW_INTERVAL = 36;
export const TRIBUTE_REVIEW_OFFSET = 15;
/** Military strength a power needs relative to a neighbour to demand tribute. */
export const TRIBUTE_STRENGTH_RATIO = 3;
/** Yearly chance (percent) that a power draws an eligible neighbour into tribute. */
export const TRIBUTE_PERCENT = 20;
/** Most tributaries one power can hold. */
export const MAX_TRIBUTARIES = 3;
/** Share of the treasury above the floor that a tributary pays each year, and the floor. */
export const TRIBUTE_RATE = 0.05;
export const TRIBUTE_FLOOR = 40;
/** Share of the overlord's strength a tributary must reach to throw off tribute, and the opinion under which it rebels. */
export const TRIBUTE_REBELLION_RATIO = 0.6;
export const TRIBUTE_REBELLION_OPINION = -20;
/** Opinion cap the protection bonus can raise a tributary's view of its overlord to. */
export const TRIBUTE_GOODWILL_CAP = 40;

/**
 * Lists the active tribute relationships.
 *
 * @param world World to read.
 * @returns The tributes, possibly empty.
 */
export function getTributes(world: WorldState): Tribute[] {
  return world.tributes ??= [];
}

/**
 * Tells whether two nations are bound by tribute, in either direction.
 *
 * @param world World to read.
 * @param a First nation.
 * @param b Second nation.
 * @returns True when one is the other's tributary.
 */
export function areTributePartners(world: WorldState, a: NationId, b: NationId): boolean {
  return !!world.tributes?.some((tribute) => (tribute.overlordId === a && tribute.tributaryId === b) || (tribute.overlordId === b && tribute.tributaryId === a));
}

/**
 * Reviews the tributary system once a year: tribute is paid, weak neighbours are drawn in and strong tributaries break free.
 *
 * @param world World to update.
 */
export function updateTribute(world: WorldState): void {
  if (getWarDeclarationMode(world) !== "diplomacy" || world.time.slowTick === 0 ||
    world.time.slowTick % TRIBUTE_REVIEW_INTERVAL !== TRIBUTE_REVIEW_OFFSET) return;
  const tributes = getTributes(world);
  const nation = (id: NationId) => world.nations.find((item) => item.id === id);
  for (const tribute of [...tributes]) {
    const overlord = nation(tribute.overlordId), tributary = nation(tribute.tributaryId);
    const relation = getRelation(world, tribute.overlordId, tribute.tributaryId);
    const gone = !overlord || !tributary || !isNationActive(overlord) || !isNationActive(tributary);
    const strong = !gone && getNationalMilitaryStrength(world, tribute.tributaryId) >= getNationalMilitaryStrength(world, tribute.overlordId) * TRIBUTE_REBELLION_RATIO;
    if (gone || strong || relation.opinion < TRIBUTE_REBELLION_OPINION || findWar(world.wars, tribute.overlordId, tribute.tributaryId)) {
      tributes.splice(tributes.indexOf(tribute), 1);
      if (!gone) {
        relation.opinion = Math.max(-100, relation.opinion - 15);
        relation.tension = Math.min(100, relation.tension + 40);
        recordSimulationEvent(world, { category: "politics", nationIds: [tribute.tributaryId, tribute.overlordId],
          message: `Tribute ended: ${tribute.tributaryId} throws off the tribute owed to ${tribute.overlordId}.` });
      }
      continue;
    }
    if (tributary.treasury && overlord.treasury && tributary.treasury.balance > TRIBUTE_FLOOR) {
      const paid = Math.floor((tributary.treasury.balance - TRIBUTE_FLOOR) * TRIBUTE_RATE);
      tributary.treasury.balance -= paid; overlord.treasury.balance += paid;
    }
    if (relation.opinion < TRIBUTE_GOODWILL_CAP) relation.opinion = Math.min(TRIBUTE_GOODWILL_CAP, relation.opinion + 3);
    relation.tension = 0;
  }
  const strengths = new Map<NationId, number>();
  const strength = (id: NationId) => strengths.get(id) ?? (strengths.set(id, getNationalMilitaryStrength(world, id)), strengths.get(id)!);
  for (const [a, b] of getAdjacentNationPairs(world)) for (const [overlordId, tributaryId] of [[a, b], [b, a]] as [NationId, NationId][]) {
    const overlord = nation(overlordId), tributary = nation(tributaryId);
    const held = tributes;
    if (!overlord || !tributary || !isNationActive(overlord) || !isNationActive(tributary) || getSubjectOverlord(world, overlordId) || getSubjectOverlord(world, tributaryId) ||
      held.some((item) => item.tributaryId === tributaryId || item.overlordId === tributaryId || item.tributaryId === overlordId) ||
      held.filter((item) => item.overlordId === overlordId).length >= MAX_TRIBUTARIES || findWar(world.wars, overlordId, tributaryId) ||
      getNationFaction(world, overlordId) && getNationFaction(world, overlordId) === getNationFaction(world, tributaryId) ||
      overlord.macroRegionIds.length < tributary.macroRegionIds.length * 1.5 || strength(overlordId) < strength(tributaryId) * TRIBUTE_STRENGTH_RATIO) continue;
    if (identityHash(`${world.worldSeed ?? 0}:${overlordId}:${tributaryId}:tribute:${world.time.slowTick}`) % 100 >= TRIBUTE_PERCENT) continue;
    held.push({ overlordId, tributaryId, sinceSlowTick: world.time.slowTick });
    recordSimulationEvent(world, { category: "politics", nationIds: [tributaryId, overlordId],
      message: `Tribute established: ${tributaryId} becomes a tributary of ${overlordId}.` });
  }
}
