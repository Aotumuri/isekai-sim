// Border forts: a nation uneasy about a neighbour raises a fort on the frontier, which steadies the border by calming tension a little every year.
import { createPlaceName } from "./commerce-state";
import { getRelation } from "./diplomacy";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getAdjacentNationPairs, getMesoById, getOwnerByMesoId } from "./world-cache";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** A fort raised against a neighbour. */
export interface BorderFort {
  nationId: NationId;
  facingId: NationId;
  districtId: MesoRegionId;
}

/** Tension from which a nation considers a fort, the treasury it needs and the cash it costs. */
export const FORT_MIN_TENSION = 40;
export const FORT_MIN_BALANCE = 250;
export const FORT_COST = 90;

/** Tension the fort removes every year, the yearly chance (percent) of building, and the most forts one nation keeps. */
export const FORT_TENSION_RELIEF = 2;
export const FORT_PERCENT = 15;
export const MAX_FORTS_PER_NATION = 3;

/**
 * Once a year steadies borders with standing forts, drops lost ones and raises new forts on tense frontiers.
 *
 * @param world World to update.
 */
export function updateBorderForts(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.fortYear === year) return;
  world.fortYear = year;
  const forts = world.borderForts ??= [], owners = getOwnerByMesoId(world), regions = getMesoById(world), seed = world.worldSeed ?? 0;
  for (const fort of [...forts]) {
    const nation = world.nations.find((item) => item.id === fort.nationId);
    if (!nation || !isNationActive(nation) || owners.get(fort.districtId) !== fort.nationId || world.occupation.mesoById.has(fort.districtId)) { forts.splice(forts.indexOf(fort), 1); continue; }
    const relation = getRelation(world, fort.nationId, fort.facingId);
    relation.tension = Math.max(0, relation.tension - FORT_TENSION_RELIEF);
  }
  for (const [aId, bId] of getAdjacentNationPairs(world)) {
    for (const [builderId, facingId] of [[aId, bId], [bId, aId]] as const) {
      const builder = world.nations.find((nation) => nation.id === builderId);
      if (!builder || !isNationActive(builder) || !builder.treasury || builder.treasury.balance < FORT_MIN_BALANCE) continue;
      if (forts.some((fort) => fort.nationId === builderId && fort.facingId === facingId) || forts.filter((fort) => fort.nationId === builderId).length >= MAX_FORTS_PER_NATION) continue;
      if (world.wars.some((war) => war.nationAId === builderId || war.nationBId === builderId)) continue;
      if (getRelation(world, builderId, facingId).tension < FORT_MIN_TENSION || identityHash(`${seed}:fort:${builderId}:${facingId}:${year}`) % 100 >= FORT_PERCENT) continue;
      const sites = [...owners].filter(([id, owner]) => owner === builderId && !world.occupation.mesoById.has(id) &&
        regions.get(id)?.neighbors.some((next) => owners.get(next.id) === facingId)).map(([id]) => id).sort();
      if (!sites.length) continue;
      const districtId = sites[identityHash(`${seed}:fort-site:${builderId}:${facingId}:${year}`) % sites.length]!;
      builder.treasury.balance -= FORT_COST;
      forts.push({ nationId: builderId, facingId, districtId });
      world.fortCount = (world.fortCount ?? 0) + 1;
      recordSimulationEvent(world, { category: "military", nationIds: [builderId, facingId],
        message: `Border fort: ${getNationName(world, builderId)} raises a fort at ${createPlaceName(world, districtId)} facing ${getNationName(world, facingId)}.` });
    }
  }
}
