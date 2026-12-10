// Defecting districts: a frontier district of a deeply restless nation sometimes throws in its lot with a richer neighbour, redrawing the map without a war.
import { createPlaceName } from "./commerce-state";
import { getRelation } from "./diplomacy";
import { getDomesticUnrest } from "./domestic-unrest";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { transferTerritories } from "./territory-transfer";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Unrest pressure from which districts start to look abroad, and the yearly chance (percent) per such nation. */
export const DEFECTION_MIN_PRESSURE = 45;
export const DEFECTION_PERCENT = 8;

/** The cash lead (as a share) the neighbour needs, and the districts the loser must keep afterwards. */
export const DEFECTION_WEALTH_EDGE = 1.5;
export const DEFECTION_MIN_REMAINING = 4;

/** Grievance and tension the loser feels toward the taker, and the most defections in a year across the world. */
export const DEFECTION_GRIEVANCE = 8;
export const DEFECTION_TENSION = 10;
export const MAX_DEFECTIONS_PER_YEAR = 1;

/**
 * Once a year lets one frontier district of a restless nation defect to a richer, friendlier neighbour.
 *
 * @param world World to update.
 */
export function updateDefectingDistricts(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.defectionYear === year) return;
  world.defectionYear = year;
  const owners = getOwnerByMesoId(world), regions = getMesoById(world), seed = world.worldSeed ?? 0;
  const fighting = (a: NationId, b: NationId) => world.wars.some((war) => (war.nationAId === a && war.nationBId === b) || (war.nationAId === b && war.nationBId === a));
  let defections = 0;
  for (const nation of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (defections >= MAX_DEFECTIONS_PER_YEAR) break;
    if (!isNationActive(nation) || getDomesticUnrest(world, nation.id).pressure < DEFECTION_MIN_PRESSURE) continue;
    if (identityHash(`${seed}:defect:${nation.id}:${year}`) % 100 >= DEFECTION_PERCENT) continue;
    const mine = [...owners].filter(([, owner]) => owner === nation.id).map(([id]) => id);
    if (mine.length <= DEFECTION_MIN_REMAINING) continue;
    const options: { id: typeof mine[number]; taker: NationId }[] = [];
    for (const id of mine.sort()) {
      if (id === nation.capitalMesoId || world.occupation.mesoById.has(id) || regions.get(id)?.type !== "land") continue;
      for (const next of regions.get(id)?.neighbors ?? []) {
        const takerId = owners.get(next.id), taker = world.nations.find((item) => item.id === takerId);
        if (!takerId || takerId === nation.id || !taker || !isNationActive(taker) || fighting(nation.id, takerId)) continue;
        if ((taker.treasury?.balance ?? 0) < (nation.treasury?.balance ?? 0) * DEFECTION_WEALTH_EDGE) continue;
        if (!options.some((option) => option.id === id && option.taker === takerId)) options.push({ id, taker: takerId });
      }
    }
    if (!options.length) continue;
    const pick = options[identityHash(`${seed}:defect-site:${nation.id}:${year}`) % options.length]!;
    if (!transferTerritories(world, [{ from: nation.id, to: pick.taker, regionIds: [pick.id] }], "unilateral")) continue;
    const relation = getRelation(world, nation.id, pick.taker);
    relation.tension = Math.min(100, relation.tension + DEFECTION_TENSION);
    relation.grievance = Math.min(100, relation.grievance + DEFECTION_GRIEVANCE);
    defections += 1;
    world.defectionCount = (world.defectionCount ?? 0) + 1;
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id, pick.taker],
      message: `Defection: ${createPlaceName(world, pick.id)} turns its back on ${getNationName(world, nation.id)} and joins ${getNationName(world, pick.taker)}.` });
  }
}
