// Stages the occasional diplomatic incident at a neighbour's court, which is either smoothed over or festers into grievance.
import { getRelation } from "./diplomacy";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { identityHash } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { buildWarAdjacency, isAtWar } from "./war-state";
import { getAdjacentNationPairs } from "./world-cache";
import type { WorldState } from "./world-state";

/** Share of years (percent) in which an incident breaks out. */
export const INCIDENT_PERCENT = 35;

/** Share of incidents (percent) that are smoothed over by an apology. */
export const APOLOGY_PERCENT = 50;

/** Opinion gained from an apology, and opinion lost, tension and grievance gained from a festering incident. */
export const APOLOGY_OPINION = 3;
export const FESTER_OPINION = 8;
export const FESTER_TENSION = 8;
export const FESTER_GRIEVANCE = 5;

/**
 * Lets an envoy cause an incident at a neighbouring court in some years.
 *
 * @param world World to update.
 */
export function updateEnvoyIncidents(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0 || world.time.slowTick % 36 !== 18) return;
  const year = getWeatherYear(world);
  const seed = `${world.worldSeed ?? 0}:envoy:${year}`;
  if (identityHash(seed) % 100 >= INCIDENT_PERCENT) return;
  const wars = buildWarAdjacency(world.wars);
  const active = new Set(world.nations.filter(isNationActive).map(({ id }) => id));
  const pairs = getAdjacentNationPairs(world).filter(([a, b]) => active.has(a) && active.has(b) && !isAtWar(a, b, wars) && !getRelation(world, a, b).crisis);
  if (!pairs.length) return;
  const [first, second] = pairs[identityHash(`${seed}:pair`) % pairs.length]!;
  const [envoy, host] = identityHash(`${seed}:order`) % 2 === 0 ? [first, second] : [second, first];
  const relation = getRelation(world, envoy, host);
  if (identityHash(`${seed}:outcome`) % 100 < APOLOGY_PERCENT) {
    relation.opinion = Math.min(100, relation.opinion + APOLOGY_OPINION);
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [envoy, host],
      message: `Envoy incident: ${envoy} apologised for an envoy's blunder at the court of ${host}.` });
  } else {
    relation.opinion = Math.max(-100, relation.opinion - FESTER_OPINION);
    relation.tension = Math.min(100, relation.tension + FESTER_TENSION);
    relation.grievance = Math.min(100, relation.grievance + FESTER_GRIEVANCE);
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [envoy, host],
      message: `Envoy scandal: the envoy of ${envoy} was expelled from the court of ${host}.` });
  }
}
