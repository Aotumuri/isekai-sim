// Monasteries: a nation stirred by unrest founds a monastery in a quiet district, which calms its people a little every year.
import { createPlaceName } from "./commerce-state";
import { getDomesticUnrest } from "./domestic-unrest";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Unrest pressure that prompts a foundation, treasury needed, cost paid, yearly chance (percent) and the most monasteries per nation. */
export const MONASTERY_MIN_PRESSURE = 20;
export const MONASTERY_MIN_BALANCE = 100;
export const MONASTERY_COST = 50;
export const MONASTERY_PERCENT = 10;
export const MAX_MONASTERIES_PER_NATION = 2;

/** Unrest pressure each monastery removes every year. */
export const MONASTERY_CALM = 1.5;

/**
 * Once a year lets monasteries calm their owners and lets restless nations found new ones.
 *
 * @param world World to update.
 */
export function updateMonasteries(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.monasteryYear === year) return;
  world.monasteryYear = year;
  const list = world.monasteries ??= [], regions = getMesoById(world), owners = getOwnerByMesoId(world), seed = world.worldSeed ?? 0;
  for (const id of [...list]) {
    const owner = owners.get(id);
    if (!owner) { list.splice(list.indexOf(id), 1); continue; }
    const unrest = getDomesticUnrest(world, owner);
    unrest.pressure = Math.max(0, unrest.pressure - MONASTERY_CALM);
  }
  for (const nation of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!isNationActive(nation) || !nation.treasury || nation.treasury.balance < MONASTERY_MIN_BALANCE) continue;
    if (getDomesticUnrest(world, nation.id).pressure < MONASTERY_MIN_PRESSURE) continue;
    if (identityHash(`${seed}:monastery:${nation.id}:${year}`) % 100 >= MONASTERY_PERCENT) continue;
    const mine = [...owners].filter(([, owner]) => owner === nation.id).map(([id]) => id);
    if (mine.filter((id) => list.includes(id)).length >= MAX_MONASTERIES_PER_NATION) continue;
    const sites = mine.filter((id) => regions.get(id)?.type === "land" && regions.get(id)?.building === null && !list.includes(id) && !world.occupation.mesoById.has(id)).sort();
    if (!sites.length) continue;
    const id = sites[identityHash(`${seed}:monastery-site:${nation.id}:${year}`) % sites.length]!;
    nation.treasury.balance -= MONASTERY_COST;
    list.push(id);
    world.monasteryCount = (world.monasteryCount ?? 0) + 1;
    recordSimulationEvent(world, { category: "politics", nationIds: [nation.id],
      message: `Monastery: ${getNationName(world, nation.id)} founds a monastery at ${createPlaceName(world, id)} to calm its people.` });
  }
}
