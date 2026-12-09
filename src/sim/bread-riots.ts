// Two hungry years in a row put the capital in the streets: bread riots shake the government.
import { getDomesticUnrest } from "./domestic-unrest";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { WorldState } from "./world-state";

/** Ration coverage below which a year counts as hungry, hungry years in a row that cause riots, and the unrest they add. */
export const RIOT_COVERAGE = 0.6;
export const RIOT_HUNGRY_YEARS = 2;
export const RIOT_UNREST = 9;

/** Years before the same nation may riot again. */
export const RIOT_COOLDOWN_YEARS = 5;

/**
 * Once a year counts each nation's hungry years and starts bread riots after a run of them.
 *
 * @param world World to update.
 */
export function updateBreadRiots(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.settings?.foodEnabled === false || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  const state = world.breadRiots ??= { lastYear: year - 1, hungryYears: new Map(), lastRiotYear: new Map() };
  if (state.lastYear === year) return;
  state.lastYear = year;
  for (const nation of world.nations) {
    if (!isNationActive(nation) || !nation.food) continue;
    const hungry = nation.food.rationCoverage < RIOT_COVERAGE ? (state.hungryYears.get(nation.id) ?? 0) + 1 : 0;
    state.hungryYears.set(nation.id, hungry);
    if (hungry < RIOT_HUNGRY_YEARS || year - (state.lastRiotYear.get(nation.id) ?? -RIOT_COOLDOWN_YEARS) < RIOT_COOLDOWN_YEARS) continue;
    state.lastRiotYear.set(nation.id, year);
    const unrest = getDomesticUnrest(world, nation.id);
    unrest.pressure = Math.min(100, unrest.pressure + RIOT_UNREST);
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Bread riots in ${getNationName(world, nation.id)}: after ${hungry} hungry years the capital's crowds storm the granaries.` });
  }
}
