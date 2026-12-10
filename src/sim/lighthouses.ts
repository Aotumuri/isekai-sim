// Lighthouses: a prosperous nation raises a lighthouse at one of its ports, which earns a little extra trade revenue every year.
import { createPlaceName } from "./commerce-state";
import { getWeatherYear } from "./harvest-weather";
import { isNationActive } from "./nation-active";
import { getNationName, identityHash } from "./nation-identity";
import { hasPoliticalTurbulence, recordSimulationEvent } from "./simulation-settings";
import { getMesoById, getOwnerByMesoId } from "./world-cache";
import type { WorldState } from "./world-state";

/** Treasury needed, cost paid, yearly chance (percent) of building, and yearly revenue per lighthouse. */
export const LIGHTHOUSE_MIN_BALANCE = 120;
export const LIGHTHOUSE_COST = 40;
export const LIGHTHOUSE_PERCENT = 10;
export const LIGHTHOUSE_REVENUE = 3;

/**
 * Once a year pays out standing lighthouses, drops those whose port is gone, and lets rich nations build new ones.
 *
 * @param world World to update.
 */
export function updateLighthouses(world: WorldState): void {
  if (!hasPoliticalTurbulence(world) || world.time.slowTick === 0) return;
  const year = getWeatherYear(world);
  if (world.lighthouseYear === year) return;
  world.lighthouseYear = year;
  const lights = world.lighthouses ??= [], regions = getMesoById(world), owners = getOwnerByMesoId(world), seed = world.worldSeed ?? 0;
  for (const id of [...lights]) {
    const owner = world.nations.find((nation) => nation.id === owners.get(id));
    if (regions.get(id)?.building !== "port") { lights.splice(lights.indexOf(id), 1); continue; }
    if (owner?.treasury && isNationActive(owner)) owner.treasury.balance += LIGHTHOUSE_REVENUE;
  }
  for (const nation of [...world.nations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!isNationActive(nation) || (nation.treasury?.balance ?? 0) < LIGHTHOUSE_MIN_BALANCE) continue;
    if (identityHash(`${seed}:lighthouse:${nation.id}:${year}`) % 100 >= LIGHTHOUSE_PERCENT) continue;
    const sites = [...owners].filter(([id, owner]) => owner === nation.id && regions.get(id)?.building === "port" && !lights.includes(id)).map(([id]) => id).sort();
    if (!sites.length) continue;
    const id = sites[identityHash(`${seed}:lighthouse-site:${nation.id}:${year}`) % sites.length]!;
    nation.treasury!.balance -= LIGHTHOUSE_COST;
    lights.push(id);
    world.lighthouseCount = (world.lighthouseCount ?? 0) + 1;
    recordSimulationEvent(world, { category: "trade", nationIds: [nation.id],
      message: `Lighthouse: ${getNationName(world, nation.id)} lights a beacon at the port of ${createPlaceName(world, id)}.` });
  }
}
