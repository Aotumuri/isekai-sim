// Draws the rivals of an overwhelming power together, so lasting alliance blocs can form around a common threat.
import { getRelation, proposeTreaty } from "./diplomacy";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getSubjectOverlord } from "./subject-governments";
import { buildWarAdjacency, isAtWar } from "./war-state";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Land a power needs relative to the runner-up to count as overwhelming. */
export const HEGEMON_LAND_RATIO = 1.4;

/** Opinion of the hegemon at or below which a nation fears it, and the fewest fearful nations that make a coalition. */
export const FEAR_MAX_OPINION = 0;
export const COALITION_MIN_MEMBERS = 2;

/** Opinion and trust fearful nations gain toward each other each year, and years before the same coalition is announced again. */
export const SOLIDARITY_OPINION = 6;
export const SOLIDARITY_TRUST = 4;
export const COALITION_ANNOUNCE_GAP_YEARS = 12;

/**
 * Warms relations among the nations that fear an overwhelming power and announces the coalition the first time.
 *
 * @param world World to update.
 */
export function updateCoalitions(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0 || world.time.slowTick % 36 !== 9) return;
  const powers = world.nations.filter(isNationActive).sort((a, b) => b.macroRegionIds.length - a.macroRegionIds.length || a.id.localeCompare(b.id));
  const [hegemon, runnerUp] = powers;
  if (!hegemon || !runnerUp || hegemon.macroRegionIds.length < runnerUp.macroRegionIds.length * HEGEMON_LAND_RATIO) return;
  const wars = buildWarAdjacency(world.wars);
  const fearful = powers.filter((nation) => nation.id !== hegemon.id && !getSubjectOverlord(world, nation.id) &&
    getRelation(world, nation.id, hegemon.id).opinion <= FEAR_MAX_OPINION);
  if (fearful.length < COALITION_MIN_MEMBERS) return;
  for (let i = 0; i < fearful.length; i++) for (let j = i + 1; j < fearful.length; j++) {
    const a = fearful[i]!.id, b = fearful[j]!.id;
    if (isAtWar(a, b, wars)) continue;
    const relation = getRelation(world, a, b);
    relation.opinion = Math.min(100, relation.opinion + SOLIDARITY_OPINION);
    relation.trust = Math.min(100, relation.trust + SOLIDARITY_TRUST);
  }
  sealAlliances(world, hegemon.id, fearful.map(({ id }) => id));
  const year = getWeatherYear(world);
  if (world.lastCoalition?.hegemonId === hegemon.id && year - world.lastCoalition.year < COALITION_ANNOUNCE_GAP_YEARS) return;
  world.lastCoalition = { hegemonId: hegemon.id as NationId, year };
  recordSimulationEvent(world, { category: "diplomacy", nationIds: [hegemon.id, ...fearful.map(({ id }) => id)],
    message: `Coalition: ${fearful.length} nations close ranks against the overwhelming power of ${hegemon.id}.` });
}

/** Signs one alliance within the coalition and one between the hegemon and its warmest outside friend. */
function sealAlliances(world: WorldState, hegemonId: NationId, fearfulIds: NationId[]): void {
  // Each proposal succeeds only if the usual treaty terms hold.
  const pairs: [NationId, NationId][] = [];
  for (let i = 0; i < fearfulIds.length; i++) for (let j = i + 1; j < fearfulIds.length; j++) pairs.push([fearfulIds[i]!, fearfulIds[j]!]);
  pairs.sort((x, y) => getRelation(world, y[0], y[1]).opinion - getRelation(world, x[0], x[1]).opinion);
  for (const [a, b] of pairs) if (proposeTreaty(world, a, b, "alliance")) break;
  const friends = world.nations.filter((nation) => nation.id !== hegemonId && !fearfulIds.includes(nation.id) && isNationActive(nation))
    .sort((a, b) => getRelation(world, b.id, hegemonId).opinion - getRelation(world, a.id, hegemonId).opinion);
  for (const friend of friends) if (proposeTreaty(world, hegemonId, friend.id, "alliance")) break;
}
