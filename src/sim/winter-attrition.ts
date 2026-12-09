// Winter bleeds armies that are still camped in a foreign land: each first day of winter they lose men to cold and hunger.
import { getOwnerByMesoId } from "./world-cache";
import { getSeason } from "./seasons";
import { getNationName } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { DAYS_PER_YEAR, fastTicksToDays } from "./time";
import type { NationId } from "../worldgen/nation";
import type { WorldState } from "./world-state";

/** Share of its manpower a land unit on foreign soil loses at the start of winter. */
export const WINTER_ATTRITION = 0.04;

/** Manpower lost across the world in one winter before the chronicle notes it. */
export const WINTER_NOTE_LOSS = 400;

/**
 * Once per year, at the first slow tick of winter, thins land units standing outside their own borders.
 *
 * @param world World to update.
 */
export function updateWinterAttrition(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || getSeason(world.time.fastTick) !== "winter") return;
  const year = Math.floor(fastTicksToDays(world.time.fastTick) / DAYS_PER_YEAR);
  if (world.winterAttritionYear === year) return;
  world.winterAttritionYear = year;
  const owners = getOwnerByMesoId(world);
  const lostByNation = new Map<NationId, number>();
  for (const unit of world.units) {
    if (unit.domain !== "land" || unit.manpower <= 0) continue;
    const owner = owners.get(unit.regionId);
    if (!owner || owner === unit.nationId) continue;
    const lost = unit.manpower * WINTER_ATTRITION;
    unit.manpower -= lost;
    lostByNation.set(unit.nationId, (lostByNation.get(unit.nationId) ?? 0) + lost);
  }
  const [worst] = [...lostByNation].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
  if (worst && worst[1] >= WINTER_NOTE_LOSS) recordSimulationEvent(world, { category: "military", nationIds: [worst[0]],
    message: `Winter campaign: the cold kills ${Math.round(worst[1])} soldiers of ${getNationName(world, worst[0])} camped on foreign soil.` });
}

/** Share of its manpower a naval unit loses to the autumn storms, and the fleet loss at which the chronicle notes it. */
export const STORM_ATTRITION = 0.05;
export const STORM_NOTE_LOSS = 150;

/**
 * Once per year, at the first slow tick of autumn, lets storms sink part of every navy's crews.
 *
 * @param world World to update.
 */
export function updateAutumnStorms(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || getSeason(world.time.fastTick) !== "autumn") return;
  const year = Math.floor(fastTicksToDays(world.time.fastTick) / DAYS_PER_YEAR);
  if (world.autumnStormYear === year) return;
  world.autumnStormYear = year;
  const lostByNation = new Map<NationId, number>();
  for (const unit of world.units) {
    if (unit.domain !== "naval" || unit.manpower <= 0) continue;
    const lost = unit.manpower * STORM_ATTRITION;
    unit.manpower -= lost;
    lostByNation.set(unit.nationId, (lostByNation.get(unit.nationId) ?? 0) + lost);
  }
  const [worst] = [...lostByNation].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
  if (worst && worst[1] >= STORM_NOTE_LOSS) recordSimulationEvent(world, { category: "military", nationIds: [worst[0]],
    message: `Autumn storms: gales drown ${Math.round(worst[1])} sailors of ${getNationName(world, worst[0])}.` });
}
