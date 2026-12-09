// Pilgrimages: believers of a nation's state faith travel to a holy city held by a friendly foreign power, enriching its owner and warming relations.
import { getRelation } from "./diplomacy";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { getStateReligion } from "./religions";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Cash a pilgrimage brings the holy city's owner, and the opinion it adds between the two nations. */
export const PILGRIM_CASH = 4;
export const PILGRIM_OPINION = 2;

/** Least opinion of the pilgrims' nation toward the host for the road to be safe. */
export const PILGRIM_MIN_OPINION = -30;

/** Most pilgrimages that start in one year, so the map and the chronicle stay readable. */
export const MAX_PILGRIMAGES_PER_YEAR = 3;

/** Yearly chance (percent) that a nation sends pilgrims to an eligible holy city. */
export const PILGRIM_PERCENT = 20;

/**
 * Once a year sends pilgrims from nations to foreign holy cities of their state faith.
 *
 * @param world World to update.
 */
export function updatePilgrimages(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.pilgrimageYear === year) return;
  world.pilgrimageYear = year;
  const owners = getOwnerByMesoId(world), seed = world.worldSeed ?? 0;
  let started = 0;
  for (const nation of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (started >= MAX_PILGRIMAGES_PER_YEAR) break;
    if (!isNationActive(nation)) continue;
    const faith = getStateReligion(world, nation.id);
    const holyCity = faith?.holyCity;
    const host = holyCity ? owners.get(holyCity) : undefined;
    if (!faith || !holyCity || !host || host === nation.id) continue;
    const hostNation = world.nations.find((item) => item.id === host);
    if (!hostNation || !isNationActive(hostNation) || world.wars.some((war) =>
      (war.nationAId === nation.id && war.nationBId === host) || (war.nationAId === host && war.nationBId === nation.id))) continue;
    const relation = getRelation(world, nation.id, host);
    if (relation.opinion < PILGRIM_MIN_OPINION || identityHash(`${seed}:pilgrim:${nation.id}:${year}`) % 100 >= PILGRIM_PERCENT) continue;
    started += 1;
    world.pilgrimageCount = (world.pilgrimageCount ?? 0) + 1;
    relation.opinion = Math.min(100, relation.opinion + PILGRIM_OPINION);
    if (hostNation.treasury) hostNation.treasury.balance += PILGRIM_CASH;
    recordEventMark(world, { kind: "pilgrim", fromId: nation.capitalMesoId, toId: holyCity });
    recordSimulationEvent(world, { category: "diplomacy", nationIds: [nation.id, host],
      message: `Pilgrimage: believers of ${getNationName(world, nation.id)} travel to ${faith.name}'s holy city in ${getNationName(world, host)}.` });
  }
}
