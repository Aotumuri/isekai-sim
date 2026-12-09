// Mutinies: in a long war, an unstable nation with empty coffers may see its troops refuse to march, shedding manpower and pushing it toward peace.
import { getDomesticUnrest } from "./domestic-unrest";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { fastTicksToDays, yearsToDays } from "./time";
import type { WorldState } from "./world-state";

/** Years a nation must have been at war, and the unrest it must suffer, before its troops may mutiny. */
export const MUTINY_WAR_YEARS = 2;
export const MUTINY_MIN_UNREST = 55;

/** Yearly chance (percent) of a mutiny, with funds in the treasury and with an empty treasury. */
export const MUTINY_PERCENT = 12;
export const UNPAID_MUTINY_PERCENT = 30;

/** Share of land manpower lost to a mutiny, and the unrest the purge of ringleaders removes. */
export const MUTINY_MANPOWER_LOSS = 0.1;
export const MUTINY_UNREST_RELIEF = 5;

/**
 * Once a year lets troops of long-suffering, restless nations mutiny.
 *
 * @param world World to update.
 */
export function updateMutinies(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0 || !world.wars.length) return;
  const year = getWeatherYear(world);
  if (world.mutinyYear === year) return;
  world.mutinyYear = year;
  const seed = world.worldSeed ?? 0;
  for (const nation of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!isNationActive(nation)) continue;
    const longWar = world.wars.some((war) => (war.nationAId === nation.id || war.nationBId === nation.id) &&
      fastTicksToDays(world.time.fastTick - war.startedAtFastTick) >= yearsToDays(MUTINY_WAR_YEARS));
    const unrest = getDomesticUnrest(world, nation.id);
    if (!longWar || unrest.pressure < MUTINY_MIN_UNREST) continue;
    const unpaid = (nation.treasury?.balance ?? 0) <= 0;
    if (identityHash(`${seed}:mutiny:${nation.id}:${year}`) % 100 >= (unpaid ? UNPAID_MUTINY_PERCENT : MUTINY_PERCENT)) continue;
    for (const unit of world.units) if (unit.nationId === nation.id && unit.domain === "land") unit.manpower *= 1 - MUTINY_MANPOWER_LOSS;
    unrest.pressure = Math.max(0, unrest.pressure - MUTINY_UNREST_RELIEF);
    world.mutinyCount = (world.mutinyCount ?? 0) + 1;
    recordSimulationEvent(world, { category: "military", nationIds: [nation.id],
      message: unpaid ? `Mutiny in ${getNationName(world, nation.id)}: unpaid troops refuse to march.` : `Mutiny in ${getNationName(world, nation.id)}: war-weary troops refuse to march.` });
  }
}
