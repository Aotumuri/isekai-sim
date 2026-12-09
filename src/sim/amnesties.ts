// Amnesties: a restless but solvent nation pardons its rebels and spends cash on goodwill, calming the people.
import { getDomesticUnrest } from "./domestic-unrest";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { recordEventMark } from "./outbreaks";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import type { WorldState } from "./world-state";

/** Unrest pressure at which a nation considers an amnesty, and the treasury it needs. */
export const AMNESTY_MIN_UNREST = 65;
export const AMNESTY_MIN_BALANCE = 500;

/** Cash the amnesty costs and the unrest pressure it removes. */
export const AMNESTY_COST = 150;
export const AMNESTY_UNREST_RELIEF = 15;

/** Yearly chance (percent) that an eligible nation grants an amnesty. */
export const AMNESTY_PERCENT = 20;

/**
 * Once a year lets restless, solvent nations grant an amnesty.
 *
 * @param world World to update.
 */
export function updateAmnesties(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.amnestyYear === year) return;
  world.amnestyYear = year;
  const seed = world.worldSeed ?? 0;
  for (const nation of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!isNationActive(nation) || !nation.treasury || nation.treasury.balance < AMNESTY_MIN_BALANCE) continue;
    const unrest = getDomesticUnrest(world, nation.id);
    if (unrest.pressure < AMNESTY_MIN_UNREST || identityHash(`${seed}:amnesty:${nation.id}:${year}`) % 100 >= AMNESTY_PERCENT) continue;
    nation.treasury.balance -= AMNESTY_COST;
    unrest.pressure = Math.max(0, unrest.pressure - AMNESTY_UNREST_RELIEF);
    world.amnestyCount = (world.amnestyCount ?? 0) + 1;
    recordEventMark(world, { kind: "freecity", fromId: nation.capitalMesoId });
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Amnesty: ${getNationName(world, nation.id)} pardons its rebels to calm the people.` });
  }
}
